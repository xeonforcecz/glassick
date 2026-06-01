# Contributing to Glassick

Thanks for your interest! Glassick is a small, self-hosted photo-frame
dashboard. Issues and pull requests are welcome.

## Development setup

```bash
npm install
npm run build       # builds shared -> client -> server -> importer
npm run dev         # Vite (:5173) + Fastify (:8080) with live reload
npm run typecheck   # type-check every workspace
```

A fresh clone runs with **no secrets**: the default config uses the keyless
`local-folder` photo source, and every optional feature (Google sync, voice,
face recognition) stays off until you provide its credential.

```bash
cp config/config.example.json config/config.json
node packages/importer/dist/index.js samples
node packages/importer/dist/index.js sync
npm start
```

## Project layout

| Path | What |
|---|---|
| `packages/shared` | zod config schema + shared TypeScript types — the single source of truth |
| `packages/server` | Fastify API + static hosting; voice endpoints live under `src/voice/` |
| `packages/client` | Svelte 5 kiosk UI; modules in `src/modules/`, layouts in `src/layouts/` |
| `packages/importer`| Nightly sync CLI + photo-source adapters in `src/adapters/` |
| `services/` | Optional Python helpers (voice + display) |
| `deploy/` | Raspberry Pi systemd units and push/setup scripts |

## Adding a dashboard module

1. Create a Svelte component in `packages/client/src/modules/`.
2. Register it in `packages/client/src/modules/registry.ts`.
3. If it takes options, add an options schema in `packages/shared/src/index.ts`.

## Adding a photo source

Implement the `PhotoSourceAdapter` interface (`packages/importer/src/types.ts`),
add it to `buildAdapter()` in `packages/importer/src/index.ts`, and extend the
`PhotoSourceSchema` discriminated union in `packages/shared/src/index.ts`.

## Guidelines

- **Never commit personal data or secrets.** `config/*.json` (except
  `*.example.json`), `secrets/`, `cache/`, and the browser profile are
  git-ignored — keep it that way. Only commit sanitized `*.example.json`
  templates.
- Keep optional features **degrading gracefully**: a missing key should disable
  the feature, not crash the app.
- Match the surrounding code style; run `npm run typecheck` before opening a PR.
- The UI is currently Czech-first — i18n contributions are very welcome.
