#!/usr/bin/env bash
# Runs on the Pi at desktop login: starts the bundled server, then Chromium kiosk.
set -euo pipefail
DIR="$HOME/glassick"
URL="http://localhost:8080"
export GLASSICK_ROOT="$DIR"
export GLASSICK_CLIENT_DIR="$DIR/web"

NODE="$(command -v node)"
if ! curl -sf "$URL/api/status" >/dev/null 2>&1; then
  nohup "$NODE" "$DIR/server.mjs" >/tmp/glassick-server.log 2>&1 &
fi

BIN="$(command -v chromium-browser || command -v chromium || true)"
if [[ -z "$BIN" ]]; then
  echo "Chromium not installed: sudo apt-get install -y chromium-browser" >&2
  exit 1
fi

# Keep the screen awake (X11).
xset s off 2>/dev/null || true
xset -dpms 2>/dev/null || true
xset s noblank 2>/dev/null || true

until curl -sf "$URL/api/status" >/dev/null 2>&1; do sleep 1; done

exec "$BIN" \
  --kiosk "$URL" \
  --disable-gpu \
  --noerrdialogs --disable-infobars --disable-session-crashed-bubble \
  --no-first-run --check-for-update-interval=31536000 \
  --start-fullscreen --incognito
