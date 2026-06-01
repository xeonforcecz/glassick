import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseConfig, type Config, type SyncStatus } from "@glassick/shared";
import { runSync } from "./ingest.js";
import { LocalFolderAdapter } from "./adapters/localFolder.js";
import { GooglePhotosScrapeAdapter } from "./adapters/googlePhotosScrape.js";
import { makeSamples } from "./samples.js";
import type { PhotoSourceAdapter } from "./types.js";

/** Repo root, found from this module so it works regardless of cwd. */
function findProjectRoot(): string {
  for (const start of [dirname(fileURLToPath(import.meta.url)), process.cwd()]) {
    let dir = start;
    for (let i = 0; i < 8; i++) {
      if (existsSync(resolve(dir, "config")) && existsSync(resolve(dir, "package.json"))) {
        return dir;
      }
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return process.cwd();
}

const ROOT = findProjectRoot();
// Anchor cwd so the scrape adapter's profile dir and any relative paths resolve
// against the repo root even when launched via an npm workspace script.
process.chdir(ROOT);
const log = (m: string) => console.log(`[import] ${m}`);

async function loadConfig(): Promise<Config> {
  // GLASSICK_CONFIG selects an alternate layout (same switch the server uses).
  const override = process.env.GLASSICK_CONFIG
    ? resolve(ROOT, process.env.GLASSICK_CONFIG)
    : null;
  const main = resolve(ROOT, "config/config.json");
  const example = resolve(ROOT, "config/config.example.json");
  const path =
    (override && existsSync(override) && override) ||
    (existsSync(main) && main) ||
    example;
  return parseConfig(JSON.parse(await readFile(path, "utf8")));
}

function buildAdapter(cfg: Config): PhotoSourceAdapter {
  const src = cfg.photoSource;
  if (src.adapter === "local-folder") {
    return new LocalFolderAdapter(resolve(ROOT, src.folder));
  }
  return new GooglePhotosScrapeAdapter(src);
}

/** Best-effort alerting for the scrape source (never throws). */
async function notify(cfg: Config, status: SyncStatus): Promise<void> {
  const src = cfg.photoSource;
  if (src.adapter !== "google-photos-scrape") return;

  const msg =
    `${cfg.app.title} sync ${status.ok ? "OK" : "FAILED: " + status.errorKind}` +
    ` (+${status.added}, total ${status.photoCount})` +
    (status.needsReauth ? " — RE-LOGIN NEEDED on the Pi" : "");

  if (src.ntfyUrl) {
    await fetch(src.ntfyUrl, {
      method: "POST",
      headers: { Title: "gphotos-scrape", Priority: status.ok ? "default" : "high" },
      body: msg,
    }).catch(() => {});
  }
  // Dead-man's-switch: ping ONLY on real success so a silent failure pages you.
  if (status.ok && src.healthcheckUrl) {
    await fetch(src.healthcheckUrl).catch(() => {});
  }
}

const cmd = process.argv[2] ?? "sync";
const cfg = await loadConfig();

switch (cmd) {
  case "login":
  case "bootstrap": {
    const adapter = buildAdapter(cfg);
    if (!adapter.bootstrap) {
      console.error(`${adapter.name} has no login step.`);
      process.exit(1);
    }
    await adapter.bootstrap();
    break;
  }

  case "check": {
    const adapter = buildAdapter(cfg);
    if (!adapter.checkAuth) {
      console.log(`${adapter.name}: nothing to authenticate.`);
      break;
    }
    const r = await adapter.checkAuth();
    console.log(
      r.authenticated ? "authenticated ✓" : `NOT authenticated: ${r.reason}`,
    );
    process.exit(r.authenticated ? 0 : 1);
    break;
  }

  case "samples": {
    const dir = resolve(ROOT, "sample-photos");
    const n = await makeSamples(dir);
    console.log(`wrote ${n} sample photos to ${dir}`);
    console.log("now run:  npm run import   (then start the server)");
    break;
  }

  case "refresh":
  case "sync":
  default: {
    const refresh = cmd === "refresh" || process.argv.includes("--refresh");
    const cacheDir = resolve(ROOT, cfg.cacheDir);
    const adapter = buildAdapter(cfg);
    log(`source: ${adapter.name} → ${cacheDir}${refresh ? " (refresh)" : ""}`);
    const status = await runSync(cfg, cacheDir, adapter, log, { refresh });
    await notify(cfg, status);
    log(
      `done: ok=${status.ok} count=${status.photoCount} added=${status.added} ` +
        `removed=${status.removed}${status.message ? ` (${status.message})` : ""}`,
    );
    process.exit(status.ok ? 0 : 1);
  }
}
