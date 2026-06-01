#!/usr/bin/env bash
# Deploy the DISPLAY-ONLY Glassick to a constrained Pi (e.g. Pi 3, 32-bit):
# a self-contained server bundle + built UI + config + a Pi-optimized photo
# cache, plus the kiosk autostart. No npm / Playwright / sharp on the Pi.
#
# Prereq on the Pi (once, needs sudo):  sudo apt-get install -y chromium-browser
# Usage: deploy/push-pi.sh <user@host | ssh-alias>
set -euo pipefail
cd "$(dirname "$0")/.."

HOST="${1:?usage: deploy/push-pi.sh <user@host or ssh-alias>}"
KEY="${GLASSICK_SSH_KEY:-$HOME/.ssh/glassick_pi}"
SSHK="ssh -i $KEY -o StrictHostKeyChecking=accept-new"
R="glassick"

echo "==> Building UI + server bundle"
npm run build --workspace @glassick/shared >/dev/null
npm run build --workspace @glassick/client >/dev/null
node deploy/build-pi.mjs

if [[ ! -d deploy/pi-cache ]]; then
  echo "!! deploy/pi-cache missing. Run after a sync:  node deploy/pack-pi-cache.mjs" >&2
  exit 1
fi

echo "==> Pushing to $HOST:~/$R"
$SSHK "$HOST" "mkdir -p $R/web $R/config $R/cache/photos"
rsync -az -e "$SSHK" deploy/pi/server.mjs "$HOST:$R/server.mjs"
rsync -az -e "$SSHK" deploy/pi-run.sh "$HOST:$R/run.sh"
rsync -az --delete -e "$SSHK" packages/client/dist/ "$HOST:$R/web/"
rsync -az -e "$SSHK" config/config.json "$HOST:$R/config/config.json"

# Voice assistant: registries + secrets (only what's present).
$SSHK "$HOST" "mkdir -p $R/secrets"
for vf in config/people.json config/events.json secrets/voice.env; do
  if [[ -f "$vf" ]]; then rsync -az -e "$SSHK" "$vf" "$HOST:$R/$vf"; fi
done

echo "==> Pushing Pi cache ($(ls deploy/pi-cache/*.jpg 2>/dev/null | wc -l | tr -d ' ') photos)"
rsync -az --delete -e "$SSHK" deploy/pi-cache/ "$HOST:$R/cache/photos/"

echo "==> Installing kiosk autostart"
$SSHK "$HOST" 'chmod +x ~/glassick/run.sh; mkdir -p ~/.config/autostart; printf "[Desktop Entry]\nType=Application\nName=Glassick\nExec=%s/glassick/run.sh\nX-GNOME-Autostart-enabled=true\n" "$HOME" > ~/.config/autostart/glassick.desktop; echo autostart-installed'

cat <<EOF

Deployed. If Chromium isn't installed yet, on the Pi run:
  sudo apt-get install -y chromium-browser
Then reboot to launch the frame:  sudo reboot
EOF
