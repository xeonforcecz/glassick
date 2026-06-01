# Glassick

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-support-ffdd00?logo=buymeacoffee&logoColor=black)](https://www.buymeacoffee.com/xeonforcecz)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A modern, modular photo-frame dashboard for the Raspberry Pi — a clean,
self-hosted replacement for **MagicMirror² + MMM-GooglePhotos**, which broke for
good when Google removed Google Photos album-read API access on 2025-03-31.

Glassick syncs a Google Photos album to a **local cache** once a night and shows
it as a full-screen Ken-Burns slideshow with overlay modules (clock, weather,
calendar). Because the frame only ever reads the local cache,
**the display keeps working even if Google or the network is down.**

```
┌──────────────────────────────────────────────┐
│ 14:32                              ⛅ 25°C City │
│ Friday, 30 May                     Fr ☀️ 27°/16° │
│                                                │
│            (your family photos,                │
│             gently panning)                    │
│                                                │
│ Mon 2 Jun · Dentist                            │
│ Wed 4 Jun · Day trip               ⚠ synced 1d │
└──────────────────────────────────────────────┘
```

## Features

- **Local-first.** Photos are cached on disk; the kiosk never depends on a live
  network or Google session to display.
- **Pluggable photo sources.** Mirror a local folder, or scrape a Google Photos
  album (the only way left to read a pre-existing shared album after the 2025
  API change).
- **Modular dashboard.** Clock, weather (keyless [Open-Meteo](https://open-meteo.com/)),
  and calendar (any iCal/ICS URL) modules placed in a MagicMirror-style region
  grid, or a full-bleed "calm" collage wall for portrait screens.
- **Everything optional degrades gracefully.** No keys, no network, no problem —
  see [Optional features](#optional-features-auto-disable-without-keys) below.
- **Raspberry Pi ready.** systemd units, a nightly sync timer, and a Chromium
  kiosk — see [`deploy/README.md`](deploy/README.md).
- **Optional Czech voice + face assistant.** A wake-word concierge that greets
  people by name and answers "show me photos from the summer holiday" — off
  unless you add API keys. See [`docs/voice-assistant.md`](docs/voice-assistant.md).

## Quick start (macOS / Linux) — no Google, no API keys needed

```bash
npm install
npm run build

# the default config is a keyless local-folder demo
cp config/config.example.json config/config.json

# create demo photos and run them through the import pipeline
node packages/importer/dist/index.js samples
node packages/importer/dist/index.js sync

# start the server, then open http://localhost:8080
npm start
```

Or for live-reload development (Vite on :5173 proxying the API to :8080):

```bash
npm run dev
```

> If `config/config.json` is absent the server falls back to
> `config/config.example.json`, so the demo runs even before you copy anything.

## How it's put together

A small npm-workspaces monorepo, all TypeScript:

| Package | What it does |
|---|---|
| `packages/shared` | Config schema (zod) + types shared by everyone |
| `packages/server` | Fastify: serves the UI, the cached photos, and weather/calendar proxy APIs |
| `packages/client` | Svelte 5 kiosk UI — region layout + pluggable modules |
| `packages/importer`| The nightly sync: pluggable photo-source **adapters** |

**Photo sources are pluggable** (`PhotoSourceAdapter`). Two ship today:

- `local-folder` — mirrors a folder into the cache (great for dev; robust fallback).
- `google-photos-scrape` — logs into Google Photos in a persistent Chromium
  profile and downloads the album's originals nightly. This is the only way to
  read a pre-existing shared album after the 2025 API change.

  > ⚠️ **Terms-of-service note.** Browser automation of Google Photos is a grey
  > area under Google's ToS. Use a **dedicated Google account** that only exists
  > for the frame and has the album shared into it — never your primary account.
  > See [`deploy/README.md`](deploy/README.md) for the recommended setup.

Switching sources is a config edit, not a rewrite.

## Configure

Copy an example to `config/config.json` (git-ignored) and edit it:

```bash
cp config/config.example.json config/config.json               # local-folder demo
# or
cp config/config.google-photos.example.json config/config.json # Google Photos
# or
cp config/config.pi5.example.json config/config.json           # full-bleed "calm" wall
```

Key fields: `app` (title/locale/timezone/layout), `image` (downscale settings),
`photoSource` (which adapter + its options), and `modules` (the dashboard
layout). Add a module by dropping a Svelte component in
`packages/client/src/modules/` and registering it in
`packages/client/src/modules/registry.ts`.

## Optional features auto-disable without keys

Glassick is designed so a fresh clone runs with **zero secrets**. Each optional
capability turns itself off (rather than crashing) when its credential is absent:

| Feature | Needs | If absent |
|---|---|---|
| Photo slideshow, clock, weather, calendar | nothing | always works |
| Google Photos sync | a one-time browser login (`npm run login`) | use the keyless `local-folder` source instead |
| Voice assistant (STT/TTS/brain) | `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `GEMINI_API_KEY` | voice endpoints return 404, the assistant overlay is hidden, the rest of the frame is unaffected |
| Face recognition / greeting | local InsightFace install (no API key) | greeter just isn't installed |

To enable voice, copy the secrets template and fill in the keys you have:

```bash
cp secrets/voice.env.example secrets/voice.env   # then edit, and set voice.enabled: true in your config
```

The server logs `voice assistant: ON` / `off` on startup and warns exactly which
key is missing if voice is enabled but a key is blank.

## CLI

```bash
node packages/importer/dist/index.js samples   # write demo photos
node packages/importer/dist/index.js sync      # sync the configured source (default)
node packages/importer/dist/index.js login     # one-time Google login (scrape source)
node packages/importer/dist/index.js check     # is the Google session still valid?
```

## Deploy to a Raspberry Pi

See **[`deploy/README.md`](deploy/README.md)** — systemd units, the nightly
timer, the Chromium kiosk, the one-time Google login, and alerting so you know
when a re-login is needed.

## Localization

The UI and the optional voice assistant currently ship **Czech-first** (the
author's family language); date/number formatting follows `app.locale`. Strings
live in the Svelte components and `packages/client/src/layouts/cs.ts`.
Internationalization PRs are very welcome.

## Support

If Glassick saved you from a dead MagicMirror setup, you can
[buy me a coffee](https://www.buymeacoffee.com/xeonforcecz) ☕ — thank you!

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md). Issues and PRs welcome.

## License

[MIT](LICENSE).
