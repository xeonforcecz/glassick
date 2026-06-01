#!/usr/bin/env bash
# Push Glassick to a Raspberry Pi OS *Desktop* and set it up fully
# (code + photo cache, remote build, Chromium autostart, nightly sync cron).
# No sudo required. Usage: deploy/push.sh <user@host | ssh-alias>
#   e.g. deploy/push.sh pi@raspberrypi.local
set -euo pipefail
cd "$(dirname "$0")/.."

HOST="${1:?usage: deploy/push.sh <user@host or ssh-alias>}"
KEY="${GLASSICK_SSH_KEY:-$HOME/.ssh/glassick_pi}"
REMOTE="${GLASSICK_REMOTE_DIR:-glassick}" # relative to the remote home dir
SSHK="ssh -i $KEY -o StrictHostKeyChecking=accept-new"

echo "==> Code -> $HOST:~/$REMOTE"
rsync -az --delete -e "$SSHK" \
  --exclude node_modules --exclude .git \
  --exclude 'packages/*/dist' --exclude dist \
  --exclude cache --exclude 'secrets/google-profile' \
  ./ "$HOST:$REMOTE/"

echo "==> Photo cache -> Pi (so the frame has photos immediately)"
$SSHK "$HOST" "mkdir -p $REMOTE/cache"
rsync -az -e "$SSHK" cache/ "$HOST:$REMOTE/cache/"

echo "==> Remote install + build + Chromium (a few minutes on a Pi)"
$SSHK "$HOST" "cd ~/$REMOTE && (npm ci || npm install) && npm run build && (npx playwright install chromium || true)"

echo "==> Configuring autostart + nightly sync (user-space, no sudo)"
$SSHK "$HOST" REMOTE="$REMOTE" 'bash -s' <<'REMOTE_SETUP'
set -e
DIR="$HOME/$REMOTE"
NODE="$(command -v node)"

# Kiosk autostart on desktop login.
mkdir -p "$HOME/.config/autostart"
cat > "$HOME/.config/autostart/glassick.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=Glassick
Exec=$DIR/deploy/kiosk.sh
X-GNOME-Autostart-enabled=true
DESK

# Nightly photo sync at 03:30 (idempotent).
CRON="30 3 * * * cd $DIR && GLASSICK_CHROME_CHANNEL=bundled $NODE packages/importer/dist/index.js sync >> /tmp/glassick-sync.log 2>&1 # glassick"
( crontab -l 2>/dev/null | grep -v '# glassick' || true ; echo "$CRON" ) | crontab -

echo "autostart + nightly cron installed; node=$NODE dir=$DIR"
REMOTE_SETUP

cat <<EOF

Pushed and configured. Remaining one-time steps on the Pi:
  1. Log in to Google on the Pi's screen (uses Chromium):
       ssh -i $KEY $HOST
       cd ~/$REMOTE && GLASSICK_CHROME_CHANNEL=bundled node packages/importer/dist/index.js login
  2. Turn off screen blanking: Raspberry Pi menu -> Preferences -> Screen Configuration
     (or 'sudo raspi-config' -> Display -> Screen Blanking -> Off).
  3. Reboot (or log out/in) to launch the kiosk:  sudo reboot

The frame already has the synced photos from your Mac, so it shows them on first boot.
EOF
