<div align="center">
  <img src="docs/assets/labsync-banner.svg" alt="labsync banner" width="100%">

  <h1>labsync</h1>

  <p>
    <strong>A session-first TUI console for syncing code to a remote lab over SSH — from Windows</strong><br/>
    <code>sync(scp-tar)</code> · <code>ssh</code> · <code>tmux</code> · <code>conda</code> · <code>Codex</code> · <code>Telegram</code>, all keyboard-driven
  </p>

  <p>
    <a href="#3-minute-start"><strong>Quick start</strong></a>
    ·
    <a href="docs/INSTALL.en.md"><strong>Install</strong></a>
    ·
    <a href="docs/WORKFLOW.en.md"><strong>Workflow</strong></a>
    ·
    <a href="docs/CONFIG.en.md"><strong>Config</strong></a>
    ·
    <a href="docs/TROUBLESHOOTING.en.md"><strong>Troubleshooting</strong></a>
    ·
    <a href="README.md"><strong>한국어</strong></a>
  </p>

  <p>
    <img alt="Platform" src="https://img.shields.io/badge/Platform-Windows-0078D6?style=for-the-badge&logo=windows&logoColor=white">
    <img alt="Node" src="https://img.shields.io/badge/Node-18%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white">
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white">
    <img alt="UI" src="https://img.shields.io/badge/UI-React%20%2B%20ink%20TUI-6B4EFF?style=for-the-badge">
  </p>

  <p>
    <img alt="CI" src="https://github.com/RURUGURU/labsync/actions/workflows/ci.yml/badge.svg">
    <img alt="Tests" src="https://img.shields.io/badge/tests-43%20passing-1F883D?style=flat-square">
    <img alt="Interface" src="https://img.shields.io/badge/interface-TUI%20only-555555?style=flat-square">
    <img alt="License" src="https://img.shields.io/badge/license-MIT-blue?style=flat-square">
  </p>
</div>

---

## What it is

**labsync** is, literally, **lab + sync**. The core is **SSH-based code sync** from *Windows* to a remote
GPU/experiment box.

```text
local code  --(SSH / scp-tar push)-->  run on the remote lab (conda · tmux · Codex)  --(pull)-->  result artifacts
```

Where a normal SSH client stops at "connect (one terminal)", labsync runs the **entire "drive one
experiment end-to-end" loop** from a single Windows screen: tar + scp the project up
(`sync.pushBefore`), prepare a `conda` env and run remotely, then pull back only the results you
declare (`metrics.json`, `checkpoints`, `runs` via `sync.pullPaths`) — all reproduced through the
`/`-command palette instead of memorized commands. Remote shells and Codex open in `tmux` windows;
remote control rides a Telegram bot from the same screen (`TUI > Telegram`).

```text
One sync : tar + scp push, pull only the declared outputs (engine = scp-tar)
One TUI  : Session Rail + Activity + Inspector + Command palette
One flow : doctor -> prepare -> status -> smoke -> attach -> codex
One input: / commands (plus natural-language hints and legacy ':' input)
```

Register a project/target/host/profile once, and `sync→doctor→prepare→smoke→attach` for that target
replays as one-line commands.

## Why one TUI

Remote experiments usually scatter across many tools (several terminals, SSH config, tmux commands,
conda activation, file-sync scripts). labsync folds that operating surface into **one screen + one
command convention**.

- A **lock** prevents conflicts when the same target already has a running job.
- Every run is recorded in `state.json` and shows up immediately in `Home`/`Runs`.
- Narrow terminals collapse panels into a **single-column overlay** instead of forcing the layout.
- `ui.language`, `ui.theme`, and `ui.showTimestamps` actually change the interface (Korean/English).

## How it works

```mermaid
flowchart LR
  User["operator"] --> TUI["labsync TUI<br/>Session Rail · Activity · Inspector · /command"]
  TUI --> Reg["Action Registry<br/>zod arg validation + executor (single source of truth)"]
  Reg --> Svc["LabsyncService<br/>config / manifest / host / project / target CRUD"]
  Reg --> WF["RemoteWorkflow<br/>doctor · prepare · status · smoke · attach · codex"]
  WF --> CB["command-builders<br/>ssh / scp / tar / tmux argv"]
  WF --> Remote["remote host (WSL / Linux + conda + tmux)"]
  TUI -. "managed from TUI > Telegram" .-> TG["Telegram daemon<br/>background worker"]
  TG --> Reg
```

The `Action Registry` is the single source of truth: every action carries a zod argument schema and an
executor, and **both the TUI and the Telegram bot** drive the same registry. `RemoteWorkflow` owns the
remote side effects (ssh/tmux/conda/scp); `LabsyncService` owns config/manifest CRUD.

## Live TUI screenshots

> These are not mockups — they are real ink frames rendered and captured (`npm run capture:screens`).

<div align="center">
  <img src="docs/assets/screenshots/labsync-home-en-wide.svg" alt="labsync home (English, wide)" width="100%">
</div>

<table>
  <tr>
    <td width="62%"><img src="docs/assets/screenshots/labsync-home-ko-wide.svg" alt="labsync home (Korean)" width="100%"></td>
    <td width="38%"><img src="docs/assets/screenshots/labsync-home-narrow.svg" alt="labsync narrow / responsive" width="100%"></td>
  </tr>
  <tr>
    <td align="center"><sub>Same screen, Korean (<code>ui.language = ko</code>)</sub></td>
    <td align="center"><sub>Narrow terminal → single-column overlay</sub></td>
  </tr>
</table>

## 3-minute start

```powershell
npm install
npm run build
.\run_labsync.ps1
```

Direct launch also works: `node dist/index.js`.

```text
/host add        # register a host (ssh alias)
/project add     # register a local project path
/target add      # register a target (host + remotePath + condaEnv)
/doctor          # check local/remote
/prepare         # sync code + prepare the remote env
/attach          # attach the tmux remote window
```

> Full requirements + troubleshooting in the [install guide](docs/INSTALL.en.md).
> Dev mode: `npm run dev` (run sources via tsx) · tests: `npm test` (vitest, 43).

## What the TUI covers

| Section | Contents |
| --- | --- |
| **Home** | current `project/target`, remote readiness, recent success/failure, active job, Telegram daemon state |
| **Runs** | `doctor` · `prepare` · `status` · `smoke` · `attach` · `session` · `shell` · `codexOpen` · `codexRun` |
| **Projects / Targets / Hosts / Profiles** | add · edit · delete · inspect |
| **Telegram** | daemon `start/stop/status`, whitelist · token env · enabled config |
| **Settings** | language · theme · timestamps · startup defaults |

## Input & auth

- Primary input is the bottom **Command palette**; the canonical prefix is `/` (e.g. `/doctor`, `/telegram status`).
- Legacy `:` input still works, but `/` is the default.
- Prefer **SSH keys**. Password fallback only uses the in-memory TUI session or the `REMOTE_PASSWORD`
  env var, and the Telegram path is always non-interactive.

## Architecture (`src/`)

- `index.ts` — entrypoint, boots the ink TUI
- `tui.tsx` + `tui-commands.ts` / `tui-editors.ts` / `tui-views.tsx` / `tui-model.ts` — TUI app, `/`-router, editors, view components, pure helpers
- `action-registry.ts` — single source of truth for every action (zod schema + executor), shared by TUI and Telegram
- `ops.ts` (`LabsyncService`) + `workflow.ts` (`RemoteWorkflow`) — config CRUD vs remote SSH/tmux/conda/scp orchestration
- `command-builders.ts` / `process-runner.ts` / `tmux.ts` / `job-state.ts` — pure builders, subprocess runners, tmux control, lock-based job state
- `telegram.ts` + `telegram-daemon.ts` + `conversation.ts` — grammy bot, background daemon, natural-language intent resolver
- `storage.ts` / `schemas.ts` / `i18n.ts` / `results.ts` / `coerce.ts` — JSON persistence (lock-based), zod schemas, i18n, result formatting, input coercion

> Primary modules only. Also under `src/`: worker entrypoints (`pty-command.ts` · `remote-shell-worker.ts` ·
> `telegram-worker.ts`) and small helpers (`runtime.ts` · `module-paths.ts` · `command-parser.ts` ·
> `service-types.ts` · `pty-helpers.ts`).

## Docs

| Doc | Contents |
| --- | --- |
| [docs/INSTALL.en.md](docs/INSTALL.en.md) | install · requirements · node-pty build |
| [docs/WORKFLOW.en.md](docs/WORKFLOW.en.md) | operating workflow (doctor → … → codex) |
| [docs/CONFIG.en.md](docs/CONFIG.en.md) | config.json / project.json layout |
| [docs/SSH.en.md](docs/SSH.en.md) | SSH alias · forwarding guide |
| [docs/TROUBLESHOOTING.en.md](docs/TROUBLESHOOTING.en.md) | common issues |
| [README.md](README.md) | 한국어 가이드 |

## Repository layout

```text
src/         TypeScript sources (TUI · action registry · service · workflow · telegram · storage)
dist/        tsc build output (gitignored)
tests/       vitest suite (43)
scripts/     screenshot capture pipeline (capture-screenshots / ansi-to-svg)
docs/        Korean/English docs + banner/screenshot assets
examples/    cnn-smoke synthetic example project
```

## Safety notes

- All settings (hosts/projects/targets/profiles) live in the runtime config
  `%APPDATA%/labsync/config.json` and per-project `.labsync/project.json`, edited **from the TUI** —
  personal config is never committed to the repo.
- The Telegram bot token is never stored in the repo; it is read only from the `TELEGRAM_BOT_TOKEN` env var.
- Before flipping the repo public, verify no personal host info or tokens remain in commits/history.

## License

[MIT](LICENSE) © RURUGURU
