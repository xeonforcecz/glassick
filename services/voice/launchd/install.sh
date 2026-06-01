#!/usr/bin/env bash
# Install the Glassick voice/vision services as launchd agents on the Mac mini.
#
#   GLASSICK_SERVER_URL=http://<frame-ip>:8080 ./install.sh
#
# Loads the always-on greeter (camera presence + greeting). Face indexing runs
# inside the nightly sync job (deploy/syncstation-sync.sh), not here.
# The wake-word agent is installed but NOT loaded — it needs a trained "Rámečku"
# model first (see ../README.md). Re-run any time to update paths.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
VOICE_DIR="$(cd "$HERE/.." && pwd)"
REPO_DIR="$(cd "$VOICE_DIR/../.." && pwd)"
PYTHON="$VOICE_DIR/.venv/bin/python"
[ -x "$PYTHON" ] || PYTHON="$(command -v python3)"
SERVER_URL="${GLASSICK_SERVER_URL:-http://localhost:8080}"
WAKE_MODEL="${GLASSICK_WAKE_MODEL:-$REPO_DIR/secrets/ramecku.onnx}"
AGENTS="$HOME/Library/LaunchAgents"
LOGDIR="$VOICE_DIR/logs"
mkdir -p "$AGENTS" "$LOGDIR"

echo "repo:    $REPO_DIR"
echo "python:  $PYTHON"
echo "server:  $SERVER_URL"
if [ "$SERVER_URL" = "http://localhost:8080" ]; then
  echo "NOTE: the frame server usually runs on the Pi — re-run with"
  echo "      GLASSICK_SERVER_URL=http://<pi-ip>:8080 ./install.sh"
fi

write_plist() {  # label  script  extra_xml
  local label="$1" script="$2" extra="$3"
  cat > "$AGENTS/$label.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key>
  <array><string>$PYTHON</string><string>$VOICE_DIR/$script</string></array>
  <key>WorkingDirectory</key><string>$VOICE_DIR</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>GLASSICK_SERVER_URL</key><string>$SERVER_URL</string>
    <key>GLASSICK_CACHE_DIR</key><string>$REPO_DIR/cache/photos</string>
    <key>GLASSICK_WAKE_MODEL</key><string>$WAKE_MODEL</string>
  </dict>
  <key>StandardOutPath</key><string>$LOGDIR/$label.log</string>
  <key>StandardErrorPath</key><string>$LOGDIR/$label.err</string>
$extra
</dict></plist>
EOF
  echo "wrote $AGENTS/$label.plist"
}

write_plist com.glassick.greeter greeter.py \
  '  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>'

write_plist com.glassick.wake wake.py \
  '  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>'

for label in com.glassick.greeter; do
  launchctl unload "$AGENTS/$label.plist" 2>/dev/null || true
  launchctl load -w "$AGENTS/$label.plist"
  echo "loaded $label"
done

echo
echo "greeter is running (face indexing runs in the nightly sync job)."
echo "wake word is installed but NOT loaded — train the model, then:"
echo "  launchctl load -w $AGENTS/com.glassick.wake.plist"
