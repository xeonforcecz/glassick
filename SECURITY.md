# Security & Privacy

## Reporting a vulnerability

Please report security issues privately by opening a
[GitHub security advisory](https://docs.github.com/en/code-security/security-advisories)
on this repository rather than a public issue. We'll respond as soon as we can.

## What stays local

Glassick is local-first by design:

- **Photos** are cached on the device under `cache/` (git-ignored) and served
  only from there.
- **API keys** (ElevenLabs, Gemini) live in `secrets/voice.env` (git-ignored)
  and are read server-side only. They are never sent to the browser.
- **Calendar ICS URLs** are kept server-side; the client receives rendered
  events, not the secret feed URL (see `sanitizeModules`).
- **Face recognition** (optional) runs entirely on-device via InsightFace. The
  face gallery lives under `secrets/` and never leaves the machine.

## Do not commit

`config/*.json` (except `*.example.json`), `secrets/`, `cache/`, the logged-in
browser profile, and screenshots of a running frame are all git-ignored. Keep
real album URLs, calendar feeds, people data, and keys out of version control.

## Google Photos scraping — terms of service

The `google-photos-scrape` photo source automates a logged-in browser session.
This is a grey area under Google's Terms of Service. Use a **dedicated Google
account** created only for the frame, with the album shared into it — never your
primary account — and accept that you use this source at your own risk.
