"""Shared paths/config for the Glassick local voice + vision services.

These run on the always-on Mac mini (the "brain"): face indexing, the camera
greeter, and the wake-word mic client. Identity/recognition stays 100% local;
only the short post-wake audio clip and the matched person KEY leave the device.
"""
import os
from pathlib import Path

# services/voice/common.py -> repo root is two levels up.
ROOT = Path(__file__).resolve().parents[2]

SERVER_URL = os.environ.get("GLASSICK_SERVER_URL", "http://localhost:8080").rstrip("/")
CACHE_DIR = Path(os.environ.get("GLASSICK_CACHE_DIR", ROOT / "cache" / "photos"))

# Face gallery + enrollment photos live under secrets/ (git-ignored). Biometric
# data never leaves the box.
GALLERY = Path(os.environ.get("GLASSICK_GALLERY", ROOT / "secrets" / "face-gallery.json"))
ENROLL_DIR = Path(os.environ.get("GLASSICK_ENROLL_DIR", ROOT / "secrets" / "faces"))

# Cosine-similarity threshold for an ArcFace match. Calibrate on YOUR photos;
# bias higher so a mis-greet (wrong name) is rarer than a missed greet.
MATCH_THRESHOLD = float(os.environ.get("GLASSICK_FACE_THRESHOLD", "0.42"))
