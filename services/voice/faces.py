"""InsightFace (buffalo_l = SCRFD detector + ArcFace embeddings) helpers shared
by enroll / index / greeter. CPU-only by default — fine on a Mac mini."""
import json

import numpy as np

from common import GALLERY, MATCH_THRESHOLD

_app = None


def get_app():
    """Lazily build the FaceAnalysis pipeline (first call downloads buffalo_l)."""
    global _app
    if _app is None:
        from insightface.app import FaceAnalysis

        _app = FaceAnalysis(name="buffalo_l", providers=["CPUExecutionProvider"])
        _app.prepare(ctx_id=0, det_size=(640, 640))
    return _app


def embed_faces(img):
    """Return [(bbox, normed_embedding), …] for a BGR image (cv2 frame)."""
    return [(f.bbox, f.normed_embedding) for f in get_app().get(img)]


def load_gallery():
    if not GALLERY.exists():
        return {}
    raw = json.loads(GALLERY.read_text())
    return {k: np.asarray(v, dtype=np.float32) for k, v in raw.items()}


def save_gallery(gallery):
    GALLERY.parent.mkdir(parents=True, exist_ok=True)
    GALLERY.write_text(
        json.dumps({k: v.tolist() for k, v in gallery.items()}, indent=2)
    )


def match(emb, gallery):
    """Best gallery match as (key, score), or (None, best_score) if below thresh."""
    best_key, best = None, -1.0
    emb = np.asarray(emb, dtype=np.float32)
    for key, ref in gallery.items():
        score = float(
            np.dot(emb, ref) / (np.linalg.norm(emb) * np.linalg.norm(ref) + 1e-9)
        )
        if score > best:
            best_key, best = key, score
    return (best_key if best >= MATCH_THRESHOLD else None), best
