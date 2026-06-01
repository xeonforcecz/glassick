// Shrinks the full-res cache into a Pi-friendly cache (smaller files, lighter on
// a Pi 3's GPU/disk). Output: deploy/pi-cache/  (+ manifest.json + status.json)
import { mkdir, readdir, readFile, writeFile, copyFile, rm } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const SRC = "cache/photos";
const OUT = "deploy/pi-cache";
const EDGE = Number(process.env.PI_EDGE ?? 1366);
const QUALITY = Number(process.env.PI_QUALITY ?? 78);

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const files = (await readdir(SRC)).filter((f) => f.endsWith(".jpg"));
let n = 0;
for (const f of files) {
  const buf = await readFile(join(SRC, f));
  const out = await sharp(buf)
    .resize({ width: EDGE, height: EDGE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: QUALITY, mozjpeg: true })
    .toBuffer();
  await writeFile(join(OUT, f), out);
  n++;
}
for (const meta of ["manifest.json", "status.json", "faces.json", "focal.json"]) {
  await copyFile(join(SRC, meta), join(OUT, meta)).catch(() => {});
}
console.log(`packed ${n} photos -> ${OUT} (maxEdge ${EDGE}, q${QUALITY})`);
