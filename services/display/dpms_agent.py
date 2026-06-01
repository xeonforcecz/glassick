"""Pi-side display power agent.

Runs on the Pi 5 (the display). Polls the frame server's /api/view and, when the
camera reports the room is empty (awake=false), cuts the HDMI panel power — and
turns it back on when someone returns. This is the real power-saving counterpart
to the in-browser dim overlay.

  GLASSICK_SERVER_URL=http://localhost:8080 python3 dpms_agent.py

Override the on/off commands for your setup (defaults use vcgencmd on the Pi):
  GLASSICK_DISPLAY_ON_CMD   (default: "vcgencmd display_power 1")
  GLASSICK_DISPLAY_OFF_CMD  (default: "vcgencmd display_power 0")
  # Wayland/labwc example:
  #   GLASSICK_DISPLAY_ON_CMD='wlr-randr --output HDMI-A-1 --on'
  #   GLASSICK_DISPLAY_OFF_CMD='wlr-randr --output HDMI-A-1 --off'
"""
import os
import subprocess
import time

import requests

SERVER = os.environ.get("GLASSICK_SERVER_URL", "http://localhost:8080").rstrip("/")
ON_CMD = os.environ.get("GLASSICK_DISPLAY_ON_CMD", "vcgencmd display_power 1")
OFF_CMD = os.environ.get("GLASSICK_DISPLAY_OFF_CMD", "vcgencmd display_power 0")
POLL_SEC = float(os.environ.get("GLASSICK_DPMS_POLL", "2"))


def set_power(on):
    cmd = ON_CMD if on else OFF_CMD
    try:
        subprocess.run(cmd, shell=True, check=False)
        print("display", "ON" if on else "OFF")
    except Exception as exc:  # noqa: BLE001
        print("display cmd failed:", exc)


def main():
    last = None
    print(f"dpms agent polling {SERVER}/api/view")
    while True:
        try:
            awake = bool(
                requests.get(f"{SERVER}/api/view", timeout=5).json().get("awake", True)
            )
        except Exception:  # noqa: BLE001 — network blip: fail safe, keep screen on
            awake = True
        if awake != last:
            set_power(awake)
            last = awake
        time.sleep(POLL_SEC)


if __name__ == "__main__":
    main()
