"""Camera greeter: when a KNOWN face stops in front of the frame, tell the
server who it is (POST /api/greeting) so the frame greets them by name and
offers photos / news / recap.

Triggering, all from the detector output:
  presence  = face bbox width >= MIN_WIDTH_FRAC of the frame (they're AT it,
              not crossing the room)
  linger    = present for >= LINGER_SEC (kills greetings for passers-by)
  cooldown  = don't re-greet the same person within COOLDOWN_SEC
Recognition is 100% local; only the matched person KEY is sent to the server.
"""
import os
import time

import cv2
import requests

from common import SERVER_URL
from faces import embed_faces, load_gallery, match

MIN_WIDTH_FRAC = float(os.environ.get("GLASSICK_FACE_MIN_WIDTH", "0.16"))
LINGER_SEC = float(os.environ.get("GLASSICK_GREET_LINGER", "1.5"))
COOLDOWN_SEC = float(os.environ.get("GLASSICK_GREET_COOLDOWN", str(20 * 60)))
ABSENT_SEC = 60.0
# Any face at least this wide counts as "someone in the room" (presence/dim).
PRESENCE_MIN_WIDTH = float(os.environ.get("GLASSICK_PRESENCE_MIN_WIDTH", "0.06"))
# Re-post presence at least this often so the server knows the camera is alive.
HEARTBEAT_SEC = float(os.environ.get("GLASSICK_PRESENCE_HEARTBEAT", "30"))


def greet(key, score):
    try:
        requests.post(f"{SERVER_URL}/api/greeting", json={"person": key}, timeout=5)
        print(f"greeted {key} ({score:.2f})")
    except Exception as exc:  # noqa: BLE001 — best-effort, keep looping
        print(f"greet failed: {exc}")


def post_presence(present):
    try:
        requests.post(f"{SERVER_URL}/api/presence", json={"present": present}, timeout=5)
        print("presence:", "on" if present else "off")
    except Exception as exc:  # noqa: BLE001
        print(f"presence post failed: {exc}")


def main():
    gallery = load_gallery()
    if not gallery:
        print("empty gallery — run enroll.py first.")
        return
    cam = int(os.environ.get("GLASSICK_CAMERA", "0"))
    cap = cv2.VideoCapture(cam)
    if not cap.isOpened():
        print(f"cannot open camera {cam}.")
        return

    present_since, last_seen, last_greeted = {}, {}, {}
    present_state, last_face_at, last_post = None, 0.0, 0.0
    print("greeter running. Ctrl-C to stop.")
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                time.sleep(0.2)
                continue
            now = time.time()
            _h, w = frame.shape[:2]
            faces = embed_faces(frame)

            # --- presence (any face) -> wake/dim the panel ---
            present_now = any((b[2] - b[0]) / w >= PRESENCE_MIN_WIDTH for b, _ in faces)
            if present_now:
                last_face_at = now
            if present_now and present_state is not True:
                present_state = True
                post_presence(True)
                last_post = now
            elif (
                not present_now
                and present_state is not False
                and now - last_face_at > ABSENT_SEC
            ):
                present_state = False
                post_presence(False)
                last_post = now
            # Heartbeat so the server's failsafe knows the camera is alive.
            if present_state is not None and now - last_post >= HEARTBEAT_SEC:
                post_presence(present_state)
                last_post = now

            # --- greeting (known face, at the frame) ---
            seen = set()
            for bbox, emb in faces:
                if (bbox[2] - bbox[0]) / w < MIN_WIDTH_FRAC:
                    continue
                key, score = match(emb, gallery)
                if not key:
                    continue
                seen.add(key)
                last_seen[key] = now
                present_since.setdefault(key, now)
                if (
                    now - present_since[key] >= LINGER_SEC
                    and now - last_greeted.get(key, 0.0) >= COOLDOWN_SEC
                ):
                    greet(key, score)
                    last_greeted[key] = now
            for key in list(present_since):
                if key not in seen and now - last_seen.get(key, 0.0) > ABSENT_SEC:
                    present_since.pop(key, None)
            time.sleep(0.3)  # ~3 fps is plenty for a greeter
    except KeyboardInterrupt:
        pass
    finally:
        cap.release()


if __name__ == "__main__":
    main()
