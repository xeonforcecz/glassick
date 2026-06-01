#!/usr/bin/env bash
# One-shot-ish setup for the Raspberry Pi. Run from the repo root.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> Installing dependencies"
npm install

echo "==> Building all packages"
npm run build

echo "==> Installing Playwright Chromium (used by the Google Photos sync)"
# System libs Chromium needs (one-time, needs sudo):
sudo npx playwright install-deps chromium || true
npx playwright install chromium

echo
echo "Done. Next steps:"
echo "  1. cp config/config.google-photos.example.json config/config.json"
echo "     then edit config/config.json: set photoSource.albumUrl (your Family album)"
echo "  2. node packages/importer/dist/index.js login    # one-time, on a screen (2FA)"
echo "  3. node packages/importer/dist/index.js sync      # test a real sync"
echo "  4. Install services (edit User=/paths in the unit files first if not 'pi'):"
echo "     sudo cp deploy/glassick-*.service deploy/glassick-*.timer /etc/systemd/system/"
echo "     sudo systemctl daemon-reload"
echo "     sudo systemctl enable --now glassick-server.service glassick-import.timer"
echo "  5. Set up the kiosk display (see deploy/README.md)."
