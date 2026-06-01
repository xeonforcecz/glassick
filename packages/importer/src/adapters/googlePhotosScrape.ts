import { mkdir, statfs } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright";
import type { GooglePhotosScrapeConfig } from "@glassick/shared";
import type {
  AdapterSyncResult,
  IngestedItem,
  PhotoSourceAdapter,
  SyncContext,
} from "../types.js";

/**
 * Syncs ONE Google Photos album from the owner's account by automating a
 * persistent, logged-in Chromium profile.
 *
 * Why this exists: Google removed Library-API read access to pre-existing
 * albums on 2025-03-31, and the Picker API needs a human every session. For an
 * unattended daily frame of your OWN album this is the only path. It is your
 * own data for personal use; run it on a DEDICATED Google account with the
 * album shared into it (see deploy/README) so a challenge never touches your
 * real account.
 *
 * Model: one-time headful `bootstrap()` to log in (incl. 2FA), then nightly
 * headless `sync()` reuses the on-disk profile. Enumeration + download use the
 * keyboard (ArrowRight to walk the lightbox, Shift+D to grab the true original)
 * rather than brittle CSS, per the design spec. Selector-sensitive bits are
 * marked SPIKE — verify them on first real run.
 */
export class GooglePhotosScrapeAdapter implements PhotoSourceAdapter {
  readonly name = "google-photos-scrape";
  private readonly profileDir: string;

  constructor(private readonly cfg: GooglePhotosScrapeConfig) {
    this.profileDir = resolve(process.cwd(), cfg.profileDir);
  }

  private async launch(headless: boolean): Promise<BrowserContext> {
    await mkdir(this.profileDir, { recursive: true });

    // Browser selection, overridable by env so one config works on Mac + Pi:
    //   GLASSICK_CHROME_CHANNEL=chrome     -> system Google Chrome (Mac/desktop)
    //   GLASSICK_CHROME_CHANNEL=bundled    -> Playwright's own Chromium (Raspberry Pi)
    //   GLASSICK_CHROME_PATH=/usr/bin/...  -> an explicit binary
    const envChannel = process.env.GLASSICK_CHROME_CHANNEL || undefined;
    const envPath = process.env.GLASSICK_CHROME_PATH || undefined;
    let channel: string | undefined = envChannel ?? this.cfg.chromeChannel;
    let executablePath: string | undefined =
      envPath ?? this.cfg.chromeExecutablePath;
    if (channel === "bundled") channel = undefined; // use Playwright's Chromium
    if (executablePath) channel = undefined;

    return chromium.launchPersistentContext(this.profileDir, {
      headless,
      channel,
      executablePath,
      args: [
        "--no-first-run",
        "--password-store=basic",
        "--use-mock-keychain",
        // Hide the automation signals Google uses to block sign-in
        // ("this browser or app may not be secure").
        "--disable-blink-features=AutomationControlled",
      ],
      ignoreDefaultArgs: ["--enable-automation"],
      viewport: { width: 1280, height: 900 },
      acceptDownloads: true,
      locale: this.cfg.locale,
    });
  }

  /** One-time, human-driven login. Run on a machine with a display. */
  async bootstrap(): Promise<void> {
    const ctx = await this.launch(false);
    const page = ctx.pages()[0] ?? (await ctx.newPage());

    // Sign in on the main Photos page FIRST. A "shared with specific people"
    // album link returns 404 when logged out, so we can't start there.
    await page
      .goto("https://photos.google.com/", { waitUntil: "domcontentloaded" })
      .catch(() => {});
    process.stdout.write(
      "\n>>> A browser window opened. Sign in to the Google account that can\n" +
        ">>> open the Family album (including 2FA). When YOUR photos load, the\n" +
        ">>> session saves automatically. (Or press Enter here when done.)\n\n",
    );

    // Auto-detect a successful login, or wait for Enter, whichever comes first.
    const onEnter = new Promise<void>((r) => process.stdin.once("data", () => r()));
    const onLogin = (async () => {
      const deadline = Date.now() + 5 * 60_000;
      while (Date.now() < deadline) {
        if (await isSignedIn(page)) return;
        await sleep(1500);
      }
    })();
    await Promise.race([onEnter, onLogin]);

    // Verify the album actually opens for this signed-in account.
    await page
      .goto(this.cfg.albumUrl, { waitUntil: "domcontentloaded" })
      .catch(() => {});
    await sleep(2500);
    const albumPhotos = await page
      .locator('a[href*="/photo/"]')
      .count()
      .catch(() => 0);
    if (albumPhotos > 0) {
      process.stdout.write(`\nAlbum OK — photos are visible.\n`);
    } else {
      process.stdout.write(
        "\nWARNING: signed in, but the album shows no photos. Check that THIS\n" +
          "account is on the album's share list and that albumUrl is correct.\n",
      );
    }

    await sleep(500);
    await ctx.close(); // flush the authenticated profile to disk
    process.stdout.write(`Session saved to ${this.profileDir}\nRun a sync next.\n`);
  }

  /** Cheap probe: open the album and report whether the session is valid. */
  async checkAuth(): Promise<{ authenticated: boolean; reason?: string }> {
    const ctx = await this.launch(true);
    try {
      const page = await ctx.newPage();
      await page.goto(this.cfg.albumUrl, { waitUntil: "domcontentloaded" });
      const health = await loginHealth(page);
      return health.ok
        ? { authenticated: true }
        : { authenticated: false, reason: health.kind };
    } finally {
      await ctx.close();
    }
  }

  async sync(ctx: SyncContext): Promise<AdapterSyncResult> {
    const { cacheDir, log } = ctx;

    // 1. Disk pre-flight.
    const freeMB = await freeDiskMB(cacheDir);
    if (freeMB !== null && freeMB < this.cfg.minFreeMB) {
      return fail("disk-full", `only ${freeMB}MB free (< ${this.cfg.minFreeMB})`);
    }

    const staging = join(cacheDir, ".staging");
    await mkdir(staging, { recursive: true });

    // When capped for testing we must NOT prune (we won't see the full album).
    const capped = typeof this.cfg.maxPhotos === "number";

    const browser = await this.launch(true);
    try {
      const page = await browser.newPage();
      await page.goto(this.cfg.albumUrl, { waitUntil: "domcontentloaded" });

      // 2. Login-health gate.
      const health = await loginHealth(page);
      if (!health.ok) {
        await snapshot(page, cacheDir);
        return {
          items: [],
          ok: false,
          needsReauth: true,
          errorKind: health.kind,
          errorMessage: `session invalid (${health.kind})`,
        };
      }

      // 3. Open the first photo to enter the lightbox.
      const firstPhoto = page.locator('a[href*="/photo/"]').first(); // SPIKE
      const opened = await firstPhoto
        .waitFor({ timeout: 20_000 })
        .then(() => true)
        .catch(() => false);
      if (!opened) {
        await snapshot(page, cacheDir);
        return fail("no-items", "no photos visible in album (UI change or empty)");
      }
      await firstPhoto.click();
      await waitForUrl(page, (u) => /\/photo\//.test(u), 15_000).catch(() => {});

      // 4. Walk the lightbox: read id, download new originals, ArrowRight.
      const items: IngestedItem[] = [];
      const presentIds = new Set<string>();
      const seen = new Set<string>();
      let enumerated = 0;
      let skipped = 0;
      let failed = 0;

      for (let i = 0; i < 50_000; i++) {
        const id = parsePhotoId(page.url());
        if (!id || seen.has(id)) break; // can't parse, or wrapped around
        seen.add(id);
        presentIds.add(id);
        enumerated++;

        const wantMore = !capped || items.length < this.cfg.maxPhotos!;
        if (wantMore && !ctx.existingIds.has(id)) {
          const out = await downloadCurrent(
            page,
            id,
            staging,
            this.cfg.perItemTimeoutMs,
          );
          if (typeof out === "object") {
            items.push({ id, suggestedName: out.path, data: out.path });
          } else if (out === "skip") {
            skipped++;
          } else {
            failed++;
          }
        }

        if (capped && items.length >= this.cfg.maxPhotos!) break;

        // Advance to the next photo. A slow-loading item can briefly fail to
        // change the URL — only treat REPEATED failures as the end of the album,
        // so the walk doesn't quit early on a laggy page (the 458-vs-834 bug).
        const before = page.url();
        let advanced = false;
        for (let attempt = 0; attempt < 4 && !advanced; attempt++) {
          await page.keyboard.press("ArrowRight");
          advanced = await waitForUrl(page, (u) => u !== before, 8_000)
            .then(() => true)
            .catch(() => false);
          if (!advanced) await sleep(1500);
        }
        if (!advanced) break;

        if (this.cfg.pacingMs > 0) await sleep(this.cfg.pacingMs);
      }

      log(
        `google-photos: enumerated ${enumerated}, downloaded ${items.length}, skipped ${skipped}, failed ${failed}`,
      );

      // 5. Classify outcome.
      if (enumerated === 0) {
        await snapshot(page, cacheDir);
        return fail("no-items", "album appeared empty");
      }
      if (failed > 0 && items.length === 0) {
        await snapshot(page, cacheDir);
        return {
          items: [],
          presentIds: capped ? null : presentIds,
          ok: false,
          errorKind: "ui-break",
          errorMessage: "could not download any photo (Google UI may have changed)",
        };
      }

      return { items, presentIds: capped ? null : presentIds, ok: true };
    } catch (err) {
      return fail("unknown", (err as Error).message);
    } finally {
      await browser.close(); // fresh browser per run avoids Pi memory leaks
    }
  }
}

/* -------------------------------- helpers -------------------------------- */

function fail(
  errorKind: NonNullable<AdapterSyncResult["errorKind"]>,
  errorMessage: string,
): AdapterSyncResult {
  return { items: [], ok: false, errorKind, errorMessage };
}

function parsePhotoId(url: string): string | null {
  return url.match(/\/photo\/([^/?#]+)/)?.[1] ?? null;
}

/** Detect logged-out / security-challenge states we can't solve headless. */
async function loginHealth(
  page: Page,
): Promise<{ ok: true } | { ok: false; kind: "logged-out" | "challenge" }> {
  if (/accounts\.google\.com/.test(page.url())) {
    return { ok: false, kind: "logged-out" };
  }
  const challenge = await page
    .locator('input[type="password"], [aria-label*="verify" i]')
    .count()
    .catch(() => 0);
  if (challenge > 0) return { ok: false, kind: "challenge" };
  return { ok: true };
}

/** True when the page shows a signed-in Google session with a photo grid. */
async function isSignedIn(page: Page): Promise<boolean> {
  const health = await loginHealth(page);
  if (!health.ok) return false;
  const grid = await page
    .locator('a[href*="/photo/"]')
    .count()
    .catch(() => 0);
  const signedIn = await page
    .locator('[aria-label*="Google Account" i], a[href*="SignOutOptions"]')
    .count()
    .catch(() => 0);
  return grid > 0 && signedIn > 0;
}

const IMAGE_EXTS = new Set([
  ".jpg", ".jpeg", ".png", ".webp", ".gif",
  ".heic", ".heif", ".avif", ".bmp", ".tif", ".tiff",
]);

type DownloadOutcome = { path: string } | "skip" | "fail";

/**
 * Press Shift+D and capture the original. Videos (.mov/.mp4) and Google's
 * multi-GB "motion photo" / multi-item .zip downloads are aborted *before*
 * the body streams (we only show stills) — that keeps the sync fast.
 * Returns "skip" for those, "fail" on timeout/error.
 */
async function downloadCurrent(
  page: Page,
  id: string,
  stagingDir: string,
  timeoutMs: number,
): Promise<DownloadOutcome> {
  try {
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: timeoutMs }),
      page.keyboard.press("Shift+D"), // Google's "download original" shortcut
    ]);
    const ext = (extname(download.suggestedFilename() || "") || ".jpg").toLowerCase();
    if (!IMAGE_EXTS.has(ext)) {
      await download.cancel().catch(() => {}); // don't stream videos / huge zips
      return "skip";
    }
    const dest = join(stagingDir, `${id.replace(/[^a-zA-Z0-9_-]/g, "_")}${ext}`);
    await download.saveAs(dest);
    return { path: dest };
  } catch {
    return "fail";
  }
}

async function freeDiskMB(dir: string): Promise<number | null> {
  try {
    const s = await statfs(dir);
    return Math.floor((s.bavail * s.bsize) / 1_048_576);
  } catch {
    return null; // statfs unsupported → skip the guard
  }
}

/** Poll the page URL (works for SPA pushState navigations) until `pred` holds. */
async function waitForUrl(
  page: Page,
  pred: (url: string) => boolean,
  timeoutMs: number,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (pred(page.url())) return;
    await sleep(120);
  }
  throw new Error("waitForUrl timeout");
}

async function snapshot(page: Page, cacheDir: string): Promise<void> {
  await page
    .screenshot({ path: join(cacheDir, "last-error.png") })
    .catch(() => {});
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
