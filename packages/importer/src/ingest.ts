import { existsSync } from "node:fs";
import { mkdir, readFile, rm, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import exifReader from "exif-reader";
import heicConvert from "heic-convert";
import {
  MANIFEST_FILE,
  STATUS_FILE,
  type Config,
  type PhotoEntry,
  type PhotoManifest,
  type SyncStatus,
} from "@glassick/shared";
import type { IngestedItem, PhotoSourceAdapter } from "./types.js";
import { makeGeocoder, type Geocoder } from "./geo.js";

const EMPTY_MANIFEST: PhotoManifest = { version: 1, photos: [] };

async function readJson<T>(file: string, fallback: T): Promise<T> {
  if (!existsSync(file)) return fallback;
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

/** Atomic write: temp file then rename. */
async function writeJsonAtomic(file: string, data: unknown): Promise<void> {
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2));
  await rename(tmp, file);
}

function safeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
}

/** Best-effort capture date (ISO) from an EXIF block. */
function exifDate(exif?: Buffer): string | undefined {
  if (!exif) return undefined;
  try {
    const t = exifReader(exif) as any;
    const d =
      t?.Photo?.DateTimeOriginal ??
      t?.Photo?.DateTimeDigitized ??
      t?.exif?.DateTimeOriginal ??
      t?.Image?.DateTime ??
      t?.image?.DateTime;
    if (d instanceof Date && !Number.isNaN(d.getTime())) return d.toISOString();
    if (typeof d === "string") {
      const x = new Date(d.replace(/^(\d{4}):(\d{2}):(\d{2})/, "$1-$2-$3"));
      if (!Number.isNaN(x.getTime())) return x.toISOString();
    }
  } catch {
    /* ignore unparseable EXIF */
  }
  return undefined;
}

/** Decimal degrees from an EXIF DMS triple ([deg, min, sec]) + N/S/E/W ref. */
function toDecimal(v: unknown, ref: unknown): number | undefined {
  let dec: number;
  if (Array.isArray(v)) {
    const [d = 0, m = 0, s = 0] = v as number[];
    dec = Number(d) + Number(m) / 60 + Number(s) / 3600;
  } else if (typeof v === "number") {
    dec = v;
  } else {
    return undefined;
  }
  if (!Number.isFinite(dec)) return undefined;
  if (typeof ref === "string" && /^[SW]/i.test(ref.trim())) dec = -dec;
  return dec;
}

/** Best-effort capture coordinates from an EXIF block. */
function exifGps(exif?: Buffer): { lat: number; lon: number } | undefined {
  if (!exif) return undefined;
  try {
    const t = exifReader(exif) as any;
    const g = t?.GPSInfo ?? t?.gps ?? t?.GPS;
    if (!g) return undefined;
    const lat = toDecimal(g.GPSLatitude ?? g.latitude, g.GPSLatitudeRef ?? g.latitudeRef);
    const lon = toDecimal(g.GPSLongitude ?? g.longitude, g.GPSLongitudeRef ?? g.longitudeRef);
    if (lat == null || lon == null) return undefined;
    if (lat === 0 && lon === 0) return undefined; // null island = no fix
    return { lat, lon };
  } catch {
    return undefined;
  }
}

/** Downscale (optional) to a uniform JPEG the Pi can render smoothly. */
async function ingestOne(
  item: IngestedItem,
  cacheDir: string,
  cfg: Config,
  geocode: Geocoder,
): Promise<PhotoEntry> {
  let buf = await readFile(item.data);
  // HEIC/HEIF: this sharp build has no HEIF decoder — convert to JPEG first.
  if (/\.(heic|heif)$/i.test(item.data)) {
    try {
      buf = Buffer.from(
        await heicConvert({ buffer: buf, format: "JPEG", quality: 0.92 }),
      );
    } catch {
      /* leave as-is; sharp will then fail and this item is skipped */
    }
  }
  const filename = `${safeId(item.id)}.jpg`;
  const dest = join(cacheDir, filename);

  // Read EXIF (for capture date) from the original before any re-encode.
  const meta: any = await sharp(buf, { failOn: "none" })
    .metadata()
    .catch(() => ({}));
  const takenAt = item.takenAt ?? exifDate(meta.exif);
  const gps = exifGps(meta.exif);
  const place = gps ? await geocode(gps.lat, gps.lon) : undefined;

  let width: number | undefined = meta.width;
  let height: number | undefined = meta.height;

  if (cfg.image.downscale) {
    const out = await sharp(buf, { failOn: "none" })
      .rotate() // honour EXIF orientation, then bake it in
      .resize({
        width: cfg.image.maxEdge,
        height: cfg.image.maxEdge,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: cfg.image.quality, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    await writeFile(dest, out.data);
    width = out.info.width;
    height = out.info.height;
  } else {
    await writeFile(dest, buf);
  }

  return {
    id: item.id,
    filename,
    width,
    height,
    takenAt,
    addedAt: new Date().toISOString(),
    mime: "image/jpeg",
    caption: item.caption,
    lat: gps?.lat,
    lon: gps?.lon,
    place,
  };
}

export async function runSync(
  cfg: Config,
  cacheDir: string,
  adapter: PhotoSourceAdapter,
  log: (msg: string) => void,
  opts: { refresh?: boolean } = {},
): Promise<SyncStatus> {
  const startedAt = Date.now();
  await mkdir(cacheDir, { recursive: true });

  const manifestFile = join(cacheDir, MANIFEST_FILE);
  const statusFile = join(cacheDir, STATUS_FILE);
  const manifest = await readJson<PhotoManifest>(manifestFile, EMPTY_MANIFEST);
  const prevStatus = await readJson<SyncStatus | null>(statusFile, null);

  const byId = new Map<string, PhotoEntry>(
    manifest.photos.map((p) => [p.id, p]),
  );
  // On a refresh we present an EMPTY "existing" set so the adapter re-fetches
  // every photo, and we re-ingest each one — back-filling EXIF date + GPS/place
  // that older cache entries never captured.
  const existingIds = opts.refresh ? new Set<string>() : new Set(byId.keys());
  const geocode = makeGeocoder(cacheDir, cfg.app.locale, log);
  if (opts.refresh) log(`refresh: re-fetching all ${byId.size} cached photos`);

  let added = 0;
  let removed = 0;
  let skipped = 0;
  let ok = true;
  let needsReauth = false;
  let errorKind: SyncStatus["errorKind"];
  let message: string | undefined;

  try {
    const result = await adapter.sync({ cacheDir, config: cfg, existingIds, log });
    needsReauth = result.needsReauth ?? false;
    errorKind = result.errorKind;
    if (result.ok === false) {
      ok = false;
      message = result.errorMessage ?? "adapter reported failure";
    }

    for (const item of result.items) {
      const prev = byId.get(item.id);
      if (prev && !opts.refresh) continue;
      try {
        const entry = await ingestOne(item, cacheDir, cfg, geocode);
        if (prev?.addedAt) entry.addedAt = prev.addedAt; // keep original cache date
        byId.set(item.id, entry);
        added++;
      } catch (err) {
        skipped++;
        log(`skip ${item.suggestedName}: ${(err as Error).message}`);
      }
    }

    // Prune photos removed from the source.
    if (result.presentIds) {
      for (const [id, entry] of [...byId]) {
        if (!result.presentIds.has(id)) {
          await rm(join(cacheDir, entry.filename), { force: true });
          byId.delete(id);
          removed++;
        }
      }
    }

    if (ok) message = `added ${added}, removed ${removed}, skipped ${skipped}`;
  } catch (err) {
    ok = false;
    errorKind = errorKind ?? "unknown";
    message = (err as Error).message;
    log(`sync failed: ${message}`);
  }

  // Newest first (by capture time, falling back to import time).
  const photos = [...byId.values()].sort((a, b) =>
    (b.takenAt ?? b.addedAt).localeCompare(a.takenAt ?? a.addedAt),
  );
  await writeJsonAtomic(manifestFile, { version: 1, photos } satisfies PhotoManifest);

  const now = new Date().toISOString();
  const status: SyncStatus = {
    adapter: adapter.name,
    ok,
    lastRunAt: now,
    lastSuccessAt: ok ? now : prevStatus?.lastSuccessAt,
    photoCount: photos.length,
    added,
    removed,
    durationMs: Date.now() - startedAt,
    message,
    needsReauth,
    errorKind,
  };
  await writeJsonAtomic(statusFile, status);

  // Clean staging area used by adapters that download to disk.
  await rm(join(cacheDir, ".staging"), { recursive: true, force: true });

  return status;
}
