#!/usr/bin/env bash
# Glassick kiosk launcher (Raspberry Pi OS Desktop).
# Ensures the server is running, then opens Chromium fullscreen on the frame.
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)"
URL="${GLASSICK_URL:-http://localhost:8080}"

# Pick whichever Chromium this Pi OS ships.
BIN="$(command -v chromium-browser || command -v chromium || true)"
if [[ -z "$BIN" ]]; then
  echo "Chromium not found. Install it: sudo apt install -y chromium-browser" >&2
  exit 1
fi

# Start the server if it isn't already answering.
if ! curl -sf "$URL/api/status" >/dev/null 2>&1; then
  ( cd "$DIR" && nohup node packages/server/dist/index.js >/tmp/glassick-server.log 2>&1 & )
fi

# Disable screen blanking / power management (X11 only; harmless under Wayland).
xset s off 2>/dev/null || true
xset -dpms 2>/dev/null || true
xset s noblank 2>/dev/null || true

# Wait until the server answers before opening the browser.
until curl -sf "$URL/api/status" >/dev/null 2>&1; do
  sleep 1
done

exec "$BIN" \
  --kiosk "$URL" \
  --noerrdialogs \
  --disable-infobars \
  --disable-session-crashed-bubble \
  --disable-translate \
  --disable-features=Translate \
  --no-first-run \
  --check-for-update-interval=31536000 \
  --autoplay-policy=no-user-gesture-required \
  --start-fullscreen \
  --incognito
