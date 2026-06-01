"""Enroll family members from a few labelled photos each.

Layout:  secrets/faces/<person-key>/*.jpg   (3-10 varied photos per person;
         include the actual evening lighting where the frame hangs).
Run:     python enroll.py          # enroll everyone
         python enroll.py alex      # just one person
Writes mean ArcFace embeddings to secrets/face-gallery.json. The <person-key>
must match a "key" in config/people.json.
"""
import sys

import cv2
import numpy as np

from common import ENROLL_DIR
from faces import embed_faces, load_gallery, save_gallery

EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def enroll_person(key, folder):
    embeddings = []
    for path in sorted(folder.iterdir()):
        if path.suffix.lower() not in EXTS:
            continue
        img = cv2.imread(str(path))
        if img is None:
            continue
        faces = embed_faces(img)
        if not faces:
            print(f"  no face in {path.name}")
            continue
        # The subject is the largest face in an enrollment photo.
        _bbox, emb = max(
            faces, key=lambda f: (f[0][2] - f[0][0]) * (f[0][3] - f[0][1])
        )
        embeddings.append(np.asarray(emb, dtype=np.float32))
    if not embeddings:
        print(f"  {key}: no usable faces — skipped")
        return None
    print(f"  {key}: enrolled from {len(embeddings)} photo(s)")
    return np.mean(np.stack(embeddings), axis=0)


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None
    if not ENROLL_DIR.exists():
        print(f"Create {ENROLL_DIR}/<person>/ with a few photos each, then rerun.")
        return
    gallery = load_gallery()
    for folder in sorted(ENROLL_DIR.iterdir()):
        if not folder.is_dir() or (only and folder.name != only):
            continue
        mean = enroll_person(folder.name, folder)
        if mean is not None:
            gallery[folder.name] = mean
    save_gallery(gallery)
    print(f"gallery -> {len(gallery)} people")


if __name__ == "__main__":
    main()
