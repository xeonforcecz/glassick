# Migrating to a Raspberry Pi 5 (arm64) — all-in-one frame

The Pi 5 is 64-bit with a real GPU, so it can be **self-contained**: it both
displays the frame *and* runs the nightly scraper. That means you can retire the
Mac sync station and drop the per-night `rsync` to the Pi —
everything lives on one box, with GPU-smooth Ken Burns + collages restored.

> Like the Pi 3, expect a short hands-on shakedown the first time — two things
> genuinely can't be verified until the hardware is in hand (marked ⚠️ below).

## What the scripts give you

- `config/config.pi5.json` (created from `config.pi5.example.json` by `setup-pi5.sh`) — display config with **Ken Burns + 3-photo collages**
  back on (the Pi 5 has the GPU for it), selected via `GLASSICK_CONFIG`.
- `deploy/setup-pi5.sh <user@pi5>` — from this laptop: rsync repo → install Node
  22 + deps + **Playwright Chromium (arm64)** + system Chromium (kiosk) → build →
  kiosk autostart → nightly 03:30 cron.
- `deploy/pi5-run.sh` — kiosk launcher, **GPU on**, serves the repo's own cache.
- `deploy/pi5-sync.sh` — nightly scrape straight into the local cache (no
  pack/push). `PAUSE_KIOSK=1` stops the kiosk during the scrape + reboots after
  (the 4 GB "worst case" lever).

## Steps

1. Flash 64-bit Raspberry Pi OS, set hostname/SSH, attach the screen. Put its
   public key in place the same way as the Pi 3 (`glassick_pi`), or add a new
   one. Confirm passwordless `sudo` (or run the remote block on the Pi directly).
2. From this laptop: `deploy/setup-pi5.sh <user>@<pi5-ip>`
3. On the Pi 5 (its screen), finish the one-time steps the script prints:
   login → first sync → reboot.

## ⚠️ Verify on arrival

**1. Session type — Wayland vs X11.** Pi OS Bookworm defaults to **Wayland**
(labwc) on the Pi 5. The kiosk + `xset` screen-blanking assume X11. Easiest:
`sudo raspi-config` → Advanced → Wayland → **X11**, reboot. (`pi5-run.sh` passes
`--ozone-platform-hint=auto` so it tries to work either way, but X11 is the
proven path from the Pi 3.) Screen-blanking on Wayland needs labwc config / a
swayidle inhibit instead of `xset`.

**2. Google login via bundled Chromium.** On the Mac the login used *real
Chrome*, which Google trusts. arm Linux has no Google Chrome, so the Pi 5 logs in
with **Playwright's bundled Chromium** + the anti-automation flags. This usually
works, but Google may still say *"this browser or app may not be secure."* If it
does:
  - **Fallback:** keep the scraper on the Mac — it already works
    — and run the Pi 5 as **display-only** (it still gains GPU-smooth animations).
    Point the Mac's `syncstation-sync.sh` `PI_HOST` at the Pi 5 and you're done.
  - Or try a **dedicated Google account** (lower challenge rate), or
    `--headless=new` tweaks.

## Once it's working

- Retire the Mac station: on the Mac, `launchctl unload
  ~/Library/LaunchAgents/com.glassick.sync.plist` (or leave it as a backup).
- The Pi 5 cron scrapes nightly at 03:30 into its own cache; the kiosk shows it.
- RAM tight (4 GB)? Edit the cron to `PAUSE_KIOSK=1 …/pi5-sync.sh` so the display
  drops during the (unwatched) scrape and the box reboots clean afterward.
- 4K wall later: point a second screen at it with `GLASSICK_CONFIG=config/config.4k.json`.
