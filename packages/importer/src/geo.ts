import { existsSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Best-effort reverse geocoding (lat/lon -> short place label) for photo
 * metadata. Uses OpenStreetMap Nominatim, which is fine for a personal frame
 * provided we (a) send a real User-Agent, (b) stay under ~1 request/second, and
 * (c) cache aggressively. Results are persisted to `geocache.json` in the cache
 * dir so a location is only looked up once, ever. Any failure degrades to "no
 * place" — it never throws into the sync.
 */
export type Geocoder = (lat: number, lon: number) => Promise<string | undefined>;

const ENDPOINT = "https://nominatim.openstreetmap.org/reverse";
const UA = "glassick/0.1 (personal photo frame; non-commercial)";
const SPACING_MS = 1100; // Nominatim asks for <= 1 req/s

/** Round to ~100 m so nearby photos share one cache entry / lookup. */
function key(lat: number, lon: number): string {
  return `${lat.toFixed(3)},${lon.toFixed(3)}`;
}

function labelFrom(addr: Record<string, string> | undefined): string | undefined {
  if (!addr) return undefined;
  const locality =
    addr.city ??
    addr.town ??
    addr.village ??
    addr.municipality ??
    addr.hamlet ??
    addr.suburb ??
    addr.county;
  const region = addr.state;
  // Prefer "Locality" alone when it's specific; add country only when abroad.
  if (locality) return locality;
  return region;
}

export function makeGeocoder(cacheDir: string, locale: string, log: (m: string) => void): Geocoder {
  const file = join(cacheDir, "geocache.json");
  let cache: Record<string, string | null> | null = null;
  let lastCall = 0;

  async function loadCache(): Promise<Record<string, string | null>> {
    if (cache) return cache;
    if (existsSync(file)) {
      try {
        cache = JSON.parse(await readFile(file, "utf8"));
        return cache!;
      } catch {
        /* fall through to fresh cache */
      }
    }
    cache = {};
    return cache;
  }

  async function saveCache(): Promise<void> {
    if (!cache) return;
    const tmp = `${file}.tmp`;
    await writeFile(tmp, JSON.stringify(cache));
    await rename(tmp, file);
  }

  return async function geocode(lat: number, lon: number): Promise<string | undefined> {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
    const c = await loadCache();
    const k = key(lat, lon);
    if (k in c) return c[k] ?? undefined; // cached hit (including a cached miss)

    // Be polite: keep at least SPACING_MS between live lookups.
    const wait = SPACING_MS - (Date.now() - lastCall);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();

    const url =
      `${ENDPOINT}?format=jsonv2&zoom=10&addressdetails=1` +
      `&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}` +
      `&accept-language=${encodeURIComponent(locale)}`;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(url, { headers: { "User-Agent": UA }, signal: ctrl.signal });
      clearTimeout(t);
      if (!res.ok) {
        log(`geocode ${k}: HTTP ${res.status}`);
        return undefined; // transient — don't cache, retry next run
      }
      const j = (await res.json()) as { address?: Record<string, string> };
      const label = labelFrom(j.address) ?? null;
      c[k] = label;
      await saveCache();
      return label ?? undefined;
    } catch (err) {
      log(`geocode ${k} failed: ${(err as Error).message}`);
      return undefined; // network/timeout — don't cache, retry next run
    }
  };
}
