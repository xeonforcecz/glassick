"""Tag every cached photo with the family members in it -> faces.json sidecar.

Reads the manifest the importer writes, runs InsightFace over each photo, and
matches each face against the enrolled gallery. The frame's server merges
faces.json at query time, so "fotky Robina" filters by person. Incremental by
default (only new photos); run nightly after the import via cron/launchd.
"""
import argparse
import json

import cv2

from common import CACHE_DIR
from faces import embed_faces, load_gallery, match

MANIFEST = CACHE_DIR / "manifest.json"
FACES_FILE = CACHE_DIR / "faces.json"
FOCAL_FILE = CACHE_DIR / "focal.json"


def focal_point(boxes, w, h):
    """Area-weighted centroid of detected face boxes, normalized to 0..1.

    The frame anchors object-fit:cover here so people stay framed instead of
    being center-cropped. Returns None when there are no usable faces; the
    client then falls back to an orientation heuristic. Clamped away from the
    extreme edges so a face near a border still leaves a little margin.
    """
    if not boxes or w <= 0 or h <= 0:
        return None
    sx = sy = sa = 0.0
    for b in boxes:
        x1, y1, x2, y2 = float(b[0]), float(b[1]), float(b[2]), float(b[3])
        a = max(0.0, x2 - x1) * max(0.0, y2 - y1)
        if a <= 0:
            continue
        sx += (x1 + x2) / 2.0 * a
        sy += (y1 + y2) / 2.0 * a
        sa += a
    if sa <= 0:
        return None
    x = min(0.92, max(0.08, (sx / sa) / w))
    y = min(0.92, max(0.08, (sy / sa) / h))
    return {"x": round(x, 4), "y": round(y, 4)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--all", action="store_true", help="re-index every photo (default: only new)"
    )
    args = ap.parse_args()

    if not MANIFEST.exists():
        print(f"No manifest at {MANIFEST}; run the importer first.")
        return
    photos = json.loads(MANIFEST.read_text()).get("photos", [])
    gallery = load_gallery()
    if not gallery:
        print("warning: empty gallery — run enroll.py first (no people will be tagged).")

    out = {}
    focal = {}
    if FACES_FILE.exists() and not args.all:
        out = json.loads(FACES_FILE.read_text())
    if FOCAL_FILE.exists() and not args.all:
        focal = json.loads(FOCAL_FILE.read_text())

    done = 0
    for p in photos:
        pid = p["id"]
        if pid in out and not args.all:
            continue
        img = cv2.imread(str(CACHE_DIR / p["filename"]))
        if img is None:
            out[pid] = []
            continue
        h, w = img.shape[:2]
        keys = []
        boxes = []
        for bbox, emb in embed_faces(img):
            boxes.append(bbox)
            key, _score = match(emb, gallery)
            if key and key not in keys:
                keys.append(key)
        out[pid] = keys
        fp = focal_point(boxes, w, h)
        if fp:
            focal[pid] = fp
        done += 1
        if done % 50 == 0:
            print(f"  indexed {done}…")

    FACES_FILE.write_text(json.dumps(out, indent=2))
    FOCAL_FILE.write_text(json.dumps(focal, indent=2))
    print(
        f"faces.json -> {len(out)} photos ({done} newly indexed); "
        f"focal.json -> {len(focal)} photos with faces"
    )


if __name__ == "__main__":
    main()
