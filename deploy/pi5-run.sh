#!/usr/bin/env bash
# Pi 5 (arm64) kiosk launcher: starts the server (self-contained, reads the
# repo's own cache) then Chromium kiosk WITH GPU. Run from the desktop session
# (XDG autostart). The Pi 5 is powerful enough for Ken Burns + collages, so no
# --disable-gpu here (unlike the Pi 3).
set -euo pipefail

DIR="$HOME/glassick"
URL="http://localhost:8080"
export PATH="/usr/local/bin:/usr/bin:$PATH"
export GLASSICK_ROOT="$DIR"
export GLASSICK_CLIENT_DIR="$DIR/packages/client/dist"
export GLASSICK_CONFIG="config/config.pi5.json"

NODE="$(command -v node)"
if ! curl -sf "$URL/api/status" >/dev/null 2>&1; then
  ( cd "$DIR" && nohup "$NODE" packages/server/dist/index.js >/tmp/glassick-server.log 2>&1 & )
fi

BIN="$(command -v chromium-browser || command -v chromium || true)"
if [[ -z "$BIN" ]]; then
  echo "Chromium not installed: sudo apt install -y chromium-browser" >&2
  exit 1
fi

# Keep the screen awake (X11; harmless under Wayland).
xset s off 2>/dev/null || true
xset -dpms 2>/dev/null || true
xset s noblank 2>/dev/null || true

until curl -sf "$URL/api/status" >/dev/null 2>&1; do sleep 1; done

# GPU stays ON. --ozone-platform-hint=auto lets Chromium pick X11/Wayland.
# If you ever get a blank screen, see deploy/PI5.md (session type troubleshooting).
exec "$BIN" \
  --kiosk "$URL" \
  --ozone-platform-hint=auto \
  --noerrdialogs --disable-infobars --disable-session-crashed-bubble \
  --no-first-run --check-for-update-interval=31536000 \
  --start-fullscreen --incognito
