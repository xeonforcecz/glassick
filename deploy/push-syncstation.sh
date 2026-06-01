#!/usr/bin/env bash
# Set up the nightly scrape station (a Mac with Chrome + a screen) from this
# laptop: rsync the repo, copy the Pi deploy key, install + build. The station
# runs the importer (scrape) nightly and pushes the photos to the Pi.
# Usage: deploy/push-syncstation.sh <user@host>     e.g. pi@raspberrypi.local
set -euo pipefail
cd "$(dirname "$0")/.."

HOST="${1:?usage: deploy/push-syncstation.sh <user@host>}"
KEY="${GLASSICK_SSH_KEY:-$HOME/.ssh/glassick_pi}"
SSHK="ssh -i $KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
R="glassick"

echo "==> Code -> $HOST:~/$R"
rsync -az --delete -e "$SSHK" \
  --exclude node_modules --exclude .git --exclude 'packages/*/dist' \
  --exclude dist --exclude cache --exclude 'secrets/google-profile' \
  --exclude 'deploy/pi' --exclude 'deploy/pi-cache' \
  ./ "$HOST:$R/"

echo "==> Copy the Pi deploy key so the station can push to the Pi"
$SSHK "$HOST" 'mkdir -p ~/.ssh && chmod 700 ~/.ssh'
rsync -az -e "$SSHK" "$KEY" "$KEY.pub" "$HOST:.ssh/"
$SSHK "$HOST" "chmod 600 ~/.ssh/$(basename "$KEY")"

echo "==> Install + build (uses system Google Chrome; skips Playwright's Chromium download)"
$SSHK "$HOST" "export PATH=/opt/homebrew/bin:/usr/local/bin:\$PATH; cd ~/$R && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install && npm run build"

cat <<EOF

Station ready. Next (one-time):
  1. Google login (a Chrome window opens on the station's screen / Screen Sharing):
       $SSHK $HOST
       cd ~/$R && node packages/importer/dist/index.js login
  2. Test the full nightly job (scrape -> shrink -> push to Pi):
       cd ~/$R && PI_HOST=pi@raspberrypi.local bash deploy/syncstation-sync.sh
  3. Install the daily 03:30 schedule:
       cd ~/$R && PI_HOST=pi@raspberrypi.local bash deploy/install-syncstation-cron.sh
EOF
