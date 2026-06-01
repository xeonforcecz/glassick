#!/usr/bin/env bash
# Pi 5 nightly job (self-contained): scrape Google Photos straight into the
# local cache the server already serves. No pack/push — same machine.
#
# Default: leave the kiosk running (Pi 5 + 4 GB usually copes; the kiosk picks
# up new photos on its next 10-min poll, no reboot needed).
# Tight on RAM? Set PAUSE_KIOSK=1 to free memory during the scrape — it stops
# the kiosk and reboots afterward so it relaunches cleanly in its session.
set -euo pipefail
cd "$HOME/glassick"

export PATH="/usr/local/bin:/usr/bin:$PATH"
export GLASSICK_ROOT="$HOME/glassick"
export GLASSICK_CONFIG="config/config.pi5.json"
export GLASSICK_CHROME_CHANNEL=bundled # Playwright's arm64 Chromium for the scrape
NODE="$(command -v node)"

if [ "${PAUSE_KIOSK:-0}" = "1" ]; then
  echo "[$(date '+%F %T')] PAUSE_KIOSK: stopping kiosk to free RAM"
  pkill -f "kiosk http://localhost:8080" 2>/dev/null || true
  sleep 2
fi

echo "[$(date '+%F %T')] scrape"
"$NODE" packages/importer/dist/index.js sync || echo "sync exited non-zero"

if [ "${PAUSE_KIOSK:-0}" = "1" ]; then
  echo "[$(date '+%F %T')] rebooting to relaunch kiosk cleanly"
  sudo reboot
fi

echo "[$(date '+%F %T')] done"
