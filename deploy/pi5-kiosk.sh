#!/usr/bin/env bash
# Pi 5 kiosk launcher (runs from the labwc desktop session via XDG autostart).
# Server is the systemd `glassick` service; this opens Chromium on it and
# RESPAWNS it if it ever crashes/OOMs (4K + GPU on a 4 GB Pi), so the wall
# self-heals without a reboot. NOTE: not `set -e` — a Chromium exit must not
# kill the loop. Portrait rotation is handled by ~/.config/kanshi/config.
set -uo pipefail
URL="http://localhost:8080"
BIN="$(command -v chromium || command -v chromium-browser)"
until curl -sf "$URL/api/status" >/dev/null 2>&1 || curl -sf "$URL/api/config" >/dev/null 2>&1; do sleep 1; done
# keep the screen awake (X11; harmless under Wayland)
xset s off 2>/dev/null || true
xset -dpms 2>/dev/null || true
xset s noblank 2>/dev/null || true
# Dedicated kiosk profile: persists font/img cache across boots (offline-safe)
# and is isolated from any ad-hoc Chromium runs.
PROFILE="$HOME/.cache/glassick-kiosk"
mkdir -p "$PROFILE"

# Respawn loop: clear any stale profile lock (from a hard kill / crash so the
# next launch never silently exits with "profile in use"), launch Chromium, and
# relaunch it if it dies.
while true; do
  rm -f "$PROFILE"/Singleton* 2>/dev/null || true
  "$BIN" \
    --kiosk "$URL" \
    --user-data-dir="$PROFILE" \
    --ozone-platform-hint=auto \
    --password-store=basic --use-mock-keychain \
    --noerrdialogs --disable-infobars --disable-session-crashed-bubble \
    --no-first-run --check-for-update-interval=31536000 \
    --start-fullscreen || true
  echo "[pi5-kiosk] chromium exited; relaunching in 3s" >&2
  sleep 3
done
