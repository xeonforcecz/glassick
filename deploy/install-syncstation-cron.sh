#!/usr/bin/env bash
# Installs a daily launchd job on the scrape station that runs syncstation-sync.sh.
# Run ON the station:
#   PI_HOST=pi@raspberrypi.local PI_REMOTE=glassick PI_EDGE=2160 bash deploy/install-syncstation-cron.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DIR="$(pwd)"
PI="${PI_HOST:-pi@raspberrypi.local}"
REMOTE="${PI_REMOTE:-glassick}"
EDGE="${PI_EDGE:-2160}"
PLIST="$HOME/Library/LaunchAgents/com.glassick.sync.plist"
mkdir -p "$HOME/Library/LaunchAgents"

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.glassick.sync</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>$DIR/deploy/syncstation-sync.sh</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PI_HOST</key><string>$PI</string>
    <key>PI_REMOTE</key><string>$REMOTE</string>
    <key>PI_EDGE</key><string>$EDGE</string>
  </dict>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>3</integer><key>Minute</key><integer>30</integer></dict>
  <key>StandardOutPath</key><string>/tmp/glassick-sync.log</string>
  <key>StandardErrorPath</key><string>/tmp/glassick-sync.err</string>
  <key>RunAtLoad</key><false/>
</dict></plist>
EOF

launchctl unload "$PLIST" 2>/dev/null || true
launchctl load "$PLIST"
echo "Installed daily job 'com.glassick.sync' (03:30) -> $PI:~/$REMOTE (PI_EDGE=$EDGE)"
echo "Logs: /tmp/glassick-sync.log  /tmp/glassick-sync.err"
echo "Run now to test:  launchctl start com.glassick.sync"
