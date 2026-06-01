# Voice & camera assistant ("Rámečku")

> **Optional & off by default.** This whole subsystem is opt-in. Glassick runs
> fine with no voice at all. It turns on only when `voice.enabled: true` in your
> config **and** the API keys below are present — otherwise the voice endpoints
> return 404, the assistant overlay is hidden, and the rest of the frame is
> unaffected. The server logs `voice assistant: ON` / `off` on startup.

Turns the frame into a proactive, Czech-speaking concierge: it recognizes who's
standing in front of it, greets them by name, and offers to show photos, read
the news, or recap the day — and you can also wake it with **"Rámečku, …"** and
ask for photos by date/person/event ("ukaž mi fotky z letní dovolené").

## Who does what

| Job | Where it runs | Notes |
|---|---|---|
| Wake word "Rámečku" | Mac mini (openWakeWord) | Czech isn't shipped — train a custom model. |
| Speech‑to‑text | ElevenLabs **Scribe** | Best documented Czech word-error rate. |
| Understanding → structured query | **Gemini 2.5 Flash** | Czech NLU + tool-calling; cheap. |
| Text‑to‑speech | ElevenLabs **Flash v2.5** | Streamed to the kiosk and played via `<audio>`. |
| **Face identity / greeting** | Mac mini (**InsightFace**, local) | Gemini/OpenAI vision *refuse* to ID real people — identity must be local. |
| Photo indexing (faces, captions) | Mac mini, **once per photo** | Nightly delta only; sidecar `faces.json`. |
| Slideshow + overlays | Pi 5 kiosk | New `assistant` module + directed mode in `photos`. |

Keys live in **`secrets/voice.env`** (git-ignored): `ELEVENLABS_API_KEY`,
`ELEVENLABS_VOICE_ID`, `GEMINI_API_KEY`. Copy the template and fill it in:

```bash
cp secrets/voice.env.example secrets/voice.env
```

The server reads them at startup; any missing key keeps voice off.

## Data flow

```
Proactive:  camera ──▶ InsightFace (mini) ──▶ POST /api/greeting {person}
                                                      │
Reactive:   "Rámečku" ─▶ mic clip ─▶ POST /api/voice/stt (Scribe) ─▶ text
                                                      │
                                       POST /api/voice/command {text, person}
                                                      ▼
                              Gemini → PhotoQuery → resolve over cache
                                                      ▼
                       ViewStore (directed view + "say") ──SSE──▶ kiosk
                                                      ▼
                    Photos shows results · Assistant speaks via /api/voice/tts
                                                      ▼
                          auto-revert to the ambient slideshow
```

## Server endpoints (added)

- `GET  /api/view` · `GET /api/view/stream` (SSE) — current view; the kiosk subscribes.
- `POST /api/voice/command` `{text, person?}` — understand + act + drive the view.
- `POST /api/voice/stt` — raw audio in, Czech text out (Scribe).
- `POST /api/voice/tts` `{text}` — streamed speech (Flash v2.5).
- `POST /api/greeting` `{person}` — the local face service triggers a greeting.
- `POST /api/presence` `{present}` — camera presence; lights/dims the panel.

All return 404 unless voice is enabled **and** its API keys are present (see the note at the top).

## Config

`config.json`:

```jsonc
"voice": {
  "enabled": true,
  "wakeWord": "Rámečku",
  "peopleFile": "config/people.json",
  "eventsFile": "config/events.json",
  "elevenlabs": { "voiceId": "…" },
  "greeting": { "cooldownMin": 20, "durationSec": 45, "offer": ["fotky", "zprávy", "shrnutí dne"] }
}
```

Plus an `assistant` module in `modules[]` (placed `bottom-center`).

**`config/people.json` / `config/events.json`** (git-ignored) are the family
"facts" Gemini uses to resolve names/events — e.g. "když se narodil Robin" maps to
a date via `events.json`. This is configuration, not AI: the birth date has to
come from you. Copy the `.example.json` files and edit.

> "Když se narodil Robin" resolves by **date**, not face matching — face
> recognition is unreliable on newborns and across a child's growth.

## Try it now (no hardware/model needed)

```bash
npm run build && npm start        # server (voice.enabled)
npm run voice:simulate            # type Czech commands
# type:  Rámečku, ukaž mi fotky když se narodil Robin
```

The frame switches to the matched photos and speaks the reply. Face greeting and
the real wake word need the Mac-mini setup in `services/voice/README.md`.

> Kiosk autoplay: launch Chromium with `--autoplay-policy=no-user-gesture-required`
> so the spoken replies play without a click.

## Presence → wake / dim

The camera greeter also reports *presence* (any face in view): `POST /api/presence`
flips the view's `awake` flag, streamed to the kiosk. When the room is empty the
client fades to black (`.dim-overlay`); for real power-off, run the Pi-side **DPMS
agent** (`services/display/`), which cuts HDMI power and restores it instantly on
return. Toggling presence never re-triggers a spoken reply (it doesn't bump `rev`).
The greeter heartbeats presence every ~30 s; if the server hears nothing for
`voice.presence.timeoutSec` (default 120) it assumes the camera died and forces
the panel back **on** — so the frame never gets stuck dark.

## Run at boot

- **Mac mini** (camera + voice) — `services/voice/launchd/`:
  `GLASSICK_SERVER_URL=http://<pi-ip>:8080 ./install.sh` loads the always-on greeter;
  the wake-word agent is installed but not loaded until the "Rámečku" model exists.
  **Face indexing runs inside the existing nightly sync** (`com.glassick.sync` →
  `deploy/syncstation-sync.sh`: scrape → index → shrink → push, which now also
  carries `faces.json`, the registries, and `secrets/voice.env`).
- **Pi 5** (display) — `services/display/`: the `glassick-dpms` systemd user
  service (presence → HDMI on/off). See that folder's README.

## Hardware

- **Mic:** ReSpeaker XVF3800 USB 4-mic array (far-field beamforming + AEC).
- **Camera:** any USB webcam (1080p is plenty; downscaled to VGA for detection).
- **Run face-rec on the mini**, not the Pi 5 — the Pi streams VGA frames; the Pi
  is busy driving the 4K kiosk.

## Cost

Indexing is **$0** (local). Per interaction is pennies (Gemini + Scribe). The one
real line item is **ElevenLabs (~$22/mo Creator)** — cache fixed phrases to stretch
it. Library size adds no recurring cost (each photo is indexed once).

## Security

API keys live only in `secrets/voice.env` (git-ignored) and are read server-side
— they are never sent to the browser. Treat them like passwords: don't commit
them, and rotate any key that may have been exposed. Face-recognition data stays
on-device (see `services/voice/`). If you enable the Google Photos scrape source,
prefer a dedicated Google account (see [`../deploy/README.md`](../deploy/README.md)).
