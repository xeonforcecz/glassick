#!/usr/bin/env bash
# All-in-one Glassick on a Raspberry Pi 5 (arm64, 64-bit Pi OS): the box
# both DISPLAYS and SCRAPES (no separate Mac station needed). Run from this
# laptop. Assumes passwordless sudo on the Pi (like the Pi 3) and a screen
# attached for the one-time Google login.
#
# Usage: deploy/setup-pi5.sh <user@pi5-host>     e.g. pi@raspberrypi.local
set -euo pipefail
cd "$(dirname "$0")/.."

HOST="${1:?usage: deploy/setup-pi5.sh <user@host>}"
KEY="${GLASSICK_SSH_KEY:-$HOME/.ssh/glassick_pi}"
SSHK="ssh -i $KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
R="glassick"

echo "==> Code -> $HOST:~/$R"
rsync -az --delete -e "$SSHK" \
  --exclude node_modules --exclude .git --exclude 'packages/*/dist' \
  --exclude dist --exclude cache --exclude 'secrets/google-profile' \
  --exclude 'deploy/pi' --exclude 'deploy/pi-cache' \
  ./ "$HOST:$R/"

echo "==> Remote setup (Node, deps, Chromium, build, autostart, nightly cron)"
$SSHK "$HOST" 'bash -s' <<'PI5'
set -e
DIR="$HOME/glassick"
cd "$DIR"

# Node 20+ (Pi OS ships an old one) — install Node 22 LTS via NodeSource if needed.
neednode=0
if ! command -v node >/dev/null; then neednode=1
elif [ "$(node -v | sed 's/v//; s/\..*//')" -lt 20 ]; then neednode=1; fi
if [ "$neednode" = 1 ]; then
  echo "installing Node 22 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

# System Chromium for the KIOSK display.
if ! command -v chromium-browser >/dev/null && ! command -v chromium >/dev/null; then
  sudo apt-get install -y chromium-browser
fi

echo "npm install + build..."
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install
npm run build

# Create the runtime Pi 5 config (calm portrait wall) from the template on first
# run. Edit its photoSource.albumUrl before the Google login step below.
[ -f config/config.pi5.json ] || cp config/config.pi5.example.json config/config.pi5.json

echo "Playwright Chromium (arm64) for the SCRAPER..."
npx playwright install chromium
sudo npx playwright install-deps chromium || true

chmod +x "$DIR/deploy/pi5-run.sh" "$DIR/deploy/pi5-sync.sh"

# Kiosk autostart on desktop login.
mkdir -p "$HOME/.config/autostart"
cat > "$HOME/.config/autostart/glassick.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=Glassick
Exec=$DIR/deploy/pi5-run.sh
X-GNOME-Autostart-enabled=true
DESK

# Nightly scrape at 03:30 (kiosk stays up; set PAUSE_KIOSK=1 in the cron if RAM is tight).
CRON="30 3 * * * $DIR/deploy/pi5-sync.sh >> /tmp/glassick-sync.log 2>&1 # glassick"
( crontab -l 2>/dev/null | grep -v '# glassick' || true ; echo "$CRON" ) | crontab -

echo "Pi 5 base setup done. node=$(node -v)"
PI5

cat <<EOF

==> Pi 5 base is set up. One-time finish ON the Pi 5 (it has a screen):
  0. Recommended: switch to X11 for a rock-solid kiosk:
       sudo raspi-config  ->  Advanced Options -> Wayland -> X11  (then reboot)
  0b. Set your album URL in the config that was just created:
       nano ~/$R/config/config.pi5.json   # edit photoSource.albumUrl
  1. Google login (Chromium window opens on the Pi 5 screen):
       cd ~/$R && GLASSICK_CHROME_CHANNEL=bundled GLASSICK_CONFIG=config/config.pi5.json \\
         node packages/importer/dist/index.js login
     -> If Google blocks it ("browser may not be secure"), use the fallback in
        deploy/PI5.md (keep scraping on the Mac, Pi 5 = display only).
  2. First full sync:
       cd ~/$R && GLASSICK_CHROME_CHANNEL=bundled GLASSICK_CONFIG=config/config.pi5.json \\
         node packages/importer/dist/index.js sync
  3. Reboot to launch the kiosk:  sudo reboot

Then it's self-contained: the Pi 5 scrapes nightly at 03:30 and displays, GPU on
(Ken Burns + collages restored via config/config.pi5.json). See deploy/PI5.md.
EOF
