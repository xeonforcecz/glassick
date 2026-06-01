import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const PALETTES: Array<[string, string, string]> = [
  ["#ff9a9e", "#fad0c4", "Family"],
  ["#a18cd1", "#fbc2eb", "Léto 2024"],
  ["#84fab0", "#8fd3f4", "Hory"],
  ["#ffecd2", "#fcb69f", "Babička"],
  ["#5ee7df", "#b490ca", "Vánoce"],
  ["#f6d365", "#fda085", "Dovolená"],
];

/**
 * Writes a handful of pretty gradient JPEGs so the frame has something to show
 * immediately, before any real photos are synced. Used by `frame-import samples`.
 */
export async function makeSamples(dir: string): Promise<number> {
  await mkdir(dir, { recursive: true });
  let n = 0;
  for (const [from, to, label] of PALETTES) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${from}"/>
        <stop offset="100%" stop-color="${to}"/>
      </linearGradient></defs>
      <rect width="1920" height="1080" fill="url(#g)"/>
      <text x="50%" y="52%" text-anchor="middle" font-family="Helvetica, Arial, sans-serif"
            font-size="120" font-weight="700" fill="rgba(255,255,255,0.92)">${label}</text>
    </svg>`;
    const buf = await sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
    await writeFile(join(dir, `sample-${++n}.jpg`), buf);
  }
  return n;
}
