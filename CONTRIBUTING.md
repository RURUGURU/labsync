# Contributing to labsync

Thanks for your interest! labsync is a Windows-first, session-centric remote-workflow TUI
(TypeScript + React/ink). 한국어 안내는 [README.md](README.md), English in [README.en.md](README.en.md).

## Dev setup

```powershell
npm install
npm run build      # tsc -> dist/
npm run dev        # run from source via tsx
npm test           # vitest (run before every PR)
```

See [docs/INSTALL.en.md](docs/INSTALL.en.md) for requirements (Node 18+, OpenSSH, `tar`, and the
`node-pty` native build on Windows).

## Project layout

All source lives under `src/`:

- `action-registry.ts` — the single source of truth for every action (a zod argument schema + an
  executor). **Add new capabilities here**; the TUI and the Telegram bot both dispatch through it.
- `ops.ts` (`LabsyncService`) — config/manifest/host/project/target CRUD.
- `workflow.ts` (`RemoteWorkflow`) — remote side effects (ssh/scp/tar/tmux/conda).
- `command-builders.ts` / `process-runner.ts` / `tmux.ts` / `job-state.ts` — pure builders, runners, tmux, locked job state.
- `tui.tsx` (+ `tui-commands` / `tui-editors` / `tui-views` / `tui-model`) — the ink TUI.
- `storage.ts` / `schemas.ts` / `i18n.ts` / `results.ts` / `coerce.ts` — persistence, zod schemas, i18n, formatting, coercion.

## Conventions

- TypeScript `strict`; ESM imports use the `.js` extension.
- Add a zod schema for any new action argument; never trust raw input.
- User-facing strings go through `i18n.ts` (`ko`/`en`).
- Keep `npm run build` clean and all tests green; add tests for new behavior.
- Don't commit personal config — runtime config lives in `%APPDATA%/labsync/`.

## Screenshots

`npm run capture:screens` re-renders the real TUI to the SVGs in `docs/assets/screenshots/`
(raw frames under `docs/assets/captures/` are gitignored).
