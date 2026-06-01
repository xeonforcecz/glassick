import { createHash } from "node:crypto";
import { readdir, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import type {
  AdapterSyncResult,
  PhotoSourceAdapter,
  SyncContext,
} from "../types.js";

const IMAGE_EXT = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp",
  ".bmp",
  ".tif",
  ".tiff",
  ".heic",
  ".heif",
  ".avif",
]);

/**
 * Mirrors a local folder into the cache. Great for development, demos, and as a
 * robust fallback source. Photo ids are derived from path + size + mtime so a
 * file only re-imports when it actually changes.
 */
export class LocalFolderAdapter implements PhotoSourceAdapter {
  readonly name = "local-folder";
  constructor(private readonly folder: string) {}

  async sync(ctx: SyncContext): Promise<AdapterSyncResult> {
    const files = await walk(this.folder);
    const items: AdapterSyncResult["items"] = [];
    const presentIds = new Set<string>();

    for (const file of files) {
      if (!IMAGE_EXT.has(extname(file).toLowerCase())) continue;
      const st = await stat(file);
      const id = createHash("sha1")
        .update(`${file}:${st.size}:${st.mtimeMs}`)
        .digest("hex");
      presentIds.add(id);
      if (ctx.existingIds.has(id)) continue;
      items.push({
        id,
        suggestedName: basename(file),
        data: file,
        takenAt: st.mtime.toISOString(),
      });
    }

    ctx.log(`local-folder: ${presentIds.size} images found, ${items.length} new`);
    return { items, presentIds, ok: true };
  }
}

async function walk(dir: string): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return []; // missing folder → no photos, not an error
  }
  const out: string[] = [];
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(full)));
    else if (e.isFile()) out.push(full);
  }
  return out;
}
