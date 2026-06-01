# Deploying Glassick on a Raspberry Pi

This guide takes you from a fresh Raspberry Pi OS install to a wall-mounted photo
frame that auto-syncs your Google Photos **Family** album once a night.

## 0. Why the sync works this way (read once)

Google **permanently removed** API read access to pre-existing albums on
2025-03-31 — that is why MMM-GooglePhotos died and cannot be fixed. There is no
official headless way to read the *Family* album anymore. Glassick therefore
logs into Google Photos as a real browser (Playwright) and downloads the album
originals nightly into a local cache. The frame only ever shows the **local
cache**, so the display never depends on Google being reachable.

This is your own data for personal use, but automated browser access does
technically violate Google's ToS (enforced via account action, not lawsuits).
**Mitigation — strongly recommended:** use a **dedicated Google account** that
only exists for the frame, and **share the Family album into it** from your main
account. Then a security challenge or lockout can never touch your real photos
or email. Keep 2FA on.

## 1. Install

```bash
git clone <your-repo> /home/pi/glassick
cd /home/pi/glassick
./deploy/setup.sh        # installs deps, builds, installs Playwright Chromium
```

## 2. Configure

```bash
cp config/config.google-photos.example.json config/config.json
nano config/config.json
```

- `photoSource.albumUrl` — open the Family album in a browser and copy its URL
  (`https://photos.google.com/album/…` for an owned album, or the
  `…/share/…` link if it was shared into the frame account).
- `photoSource.chromeExecutablePath` — optional; set to `/usr/bin/chromium` to
  use the system Chromium instead of Playwright's.
- `modules` — adjust the clock/weather (lat/lon) and add your calendar's
  **secret iCal URL** to `calendar.options.icsUrls`.
- `photoSource.ntfyUrl` / `healthcheckUrl` — optional alerting (see §6).

## 3. One-time Google login (on a screen)

The login must be done **on the Pi, with a display attached** (the saved session
is not portable between machines). It opens a real browser window:

```bash
node packages/importer/dist/index.js login
```

Log in fully (including 2FA), confirm the album loads, then press Enter in the
terminal. The authenticated session is saved to `secrets/google-profile/`.

Back it up so a future re-login is a restore, not a redo:

```bash
tar czf secrets/google-profile-backup.tgz -C secrets google-profile
```

Test a real sync:

```bash
node packages/importer/dist/index.js sync     # downloads originals into cache/photos
node packages/importer/dist/index.js check    # is the session still valid?
```

## 4. Run as services

Edit `User=` and the paths in the unit files if you are not user `pi` at
`/home/pi/glassick`, then:

```bash
sudo cp deploy/glassick-server.service \
        deploy/glassick-import.service \
        deploy/glassick-import.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now glassick-server.service glassick-import.timer
```

- `glassick-server` serves the frame at `http://localhost:8080`.
- `glassick-import.timer` runs the sync nightly (~03:30, with jitter).

## 4b. Switching layouts (1080p TV ↔ 4K portrait wall)

The UI scales to whatever screen it runs on — sizes are `vmin`-based and the photo
collage rearranges by orientation — so the only thing that changes per screen is
**which config file** the server loads, chosen with the `GLASSICK_CONFIG` env var:

- **Default (landscape TV):** unset — uses `config/config.json`.
  Clock + calendar down the left, weather top-right, 1–3 photos per slide.
- **4K portrait wall** (LG 43" mounted vertical, ~60×100 cm): copy
  `config/config.4k.example.json` to `config/config.4k.json` (edit the album URL),
  then set `GLASSICK_CONFIG=config/config.4k.json`.
  Clock top-left, weather top-right, calendar bottom-left, and **4–8 photos per
  slide** as a collage (each tile stays well above the 10×15 cm minimum at this
  size). Also rotate the display to portrait — e.g. add `video=HDMI-A-1:2160x3840@60,rotate=90`
  to `/boot/firmware/cmdline.txt`, or `xrandr --output HDMI-1 --rotate left` on X11.

To switch, uncomment the line already in `deploy/glassick-server.service`:

```ini
Environment=GLASSICK_CONFIG=config/config.4k.json
```

then `sudo systemctl daemon-reload && sudo systemctl restart glassick-server`.
The importer reads the same variable, so export it for the import job too if you
want the 4K config's higher `image.maxEdge` (2560) when re-fetching photos.
Relative paths resolve against the repo root; absolute paths also work. Remove the
line to switch back — no rebuild needed.

## 5. The kiosk display

**Pi OS Desktop (easiest):** autostart Chromium on login. Create
`~/.config/autostart/glassick.desktop`:

```ini
[Desktop Entry]
Type=Application
Name=Glassick
Exec=/home/pi/glassick/deploy/kiosk.sh
X-GNOME-Autostart-enabled=true
```

**Pi OS Lite (appliance):** use `cage` and the provided unit:

```bash
sudo apt install -y cage chromium-browser
sudo cp deploy/glassick-kiosk.service /etc/systemd/system/
sudo systemctl enable --now glassick-kiosk.service
```

## 6. Alerting & the re-login chore (important for "set and forget")

A logged-in browser session lasts **weeks to a few months** when exercised
daily, but is not guaranteed — a password change, "sign out all devices", or a
security challenge invalidates it immediately. When that happens the sync writes
`needsReauth`, the frame shows a small "Photos need re-login" badge, and (if
configured) you get pinged. Fixing it is a 5-minute `login` re-run on the Pi.

Set up alerts so you find out before the family does:

- `ntfyUrl`: create a topic at [ntfy.sh](https://ntfy.sh) (or self-host) and put
  the topic URL in config. You get a push on every sync (high priority on
  failure / re-login needed).
- `healthcheckUrl`: a [healthchecks.io](https://healthchecks.io) ping URL. It is
  pinged **only on success**, so a *missing* ping (machine down, cron misfired,
  silent logout) pages you — catching failures a success-only alert would miss.

## 7. Troubleshooting

- **Frame shows the same photos / "synced N days ago" badge:** the nightly sync
  is failing. `sudo journalctl -u glassick-import.service -n 50`, and check
  `cache/photos/status.json` + `cache/photos/last-error.png`.
- **`needsReauth` / logged out:** re-run `node packages/importer/dist/index.js login`.
- **Downloads time out:** large videos can stall; they are skipped and retried
  next run. Increase `perItemTimeoutMs` if needed.
- **HEIC photos missing:** the bundled `sharp` may lack HEIC support; such files
  are skipped. Set the album/phone to export JPEG, or install a HEIC-capable
  `sharp`. (Most synced web-download originals are fine.)
- **Account locale:** keep the frame Google account UI language **English (US)** —
  the keyboard-driven download flow is locale-sensitive.
