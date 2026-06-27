# labsync config layout

> Language: **English** · [한국어](CONFIG.ko.md)

All labsync settings are edited **directly from the TUI** (`Hosts`, `Projects`, `Targets`,
`Profiles`, `Settings`, `Telegram`). You rarely hand-edit the JSON below — it is a **reference format**
for backup, review, and troubleshooting. Values are validated by the zod schemas in `src/schemas.ts`.

Settings live in two places:

```text
%APPDATA%/labsync/config.json    # hosts · projects · profiles · UI · startup · Telegram
<project>/.labsync/project.json  # per-project targets · sync · command manifest
%APPDATA%/labsync/state.json     # job history / active jobs (TUI-managed, do not hand-edit)
```

> `LABSYNC_HOME` overrides the settings root (default: `%APPDATA%/labsync`).

## 1. `config.json`

```json
{
  "hosts": {
    "gpu-lab": {
      "sshAlias": "gpu-lab",
      "displayName": "GPU Lab",
      "notes": "WSL-first remote experiment target",
      "defaultRemoteRoot": "~/projects",
      "clearAllForwardingsForNonInteractive": true,
      "manualForwardNotes": "1455 -> localhost:1455"
    }
  },
  "projects": {
    "vision-train": {"path": "/mnt/c/Users/you/work/vision-train", "defaultTarget": "gpu"}
  },
  "ui": {"language": "auto", "theme": "dark", "showTimestamps": true},
  "startup": {"rememberLastProject": true, "rememberLastTarget": true, "defaultProject": null, "defaultHost": null},
  "behavior": {"commandHistorySize": 50, "confirmBeforeShell": true, "confirmBeforeAttach": false},
  "profiles": {},
  "telegram": {"enabled": false, "mode": "polling", "botTokenEnv": "TELEGRAM_BOT_TOKEN", "allowedUserIds": [], "allowedChatIds": []}
}
```

- **hosts.\<name>** — `sshAlias` (required, must exist in `~/.ssh/config`); optional `displayName`, `notes`,
  `defaultRemoteRoot`, `clearAllForwardingsForNonInteractive` (non-interactive SSH guard), `manualForwardNotes`.
- **projects.\<name>** — `path` (local project path, absolute or repo-relative) and optional `defaultTarget`.
- **ui / startup / behavior** — `ui.language` (`ko`/`en`/`auto`), `ui.theme` (`dark`/`light`/`system`),
  `ui.showTimestamps`; remember-last + default project/host; command-history size and shell/attach confirmations.
- **telegram** — `enabled`, `mode` (`polling`), `botTokenEnv` (env var name to read the token from),
  `allowedUserIds`/`allowedChatIds` whitelists. The **token itself is never stored** — only read from the env var.

## 2. `<project>/.labsync/project.json`

Per-project remote manifest (targets, sync, commands).

```json
{
  "project": "vision-train",
  "targets": {
    "gpu": {"host": "gpu-lab", "remotePath": "~/projects/vision-train", "condaEnv": "vision-train"}
  },
  "sync": {
    "engine": "scp-tar",
    "exclude": [".venv", "__pycache__", "data"],
    "pullPaths": ["metrics.json", "checkpoints", "runs"],
    "pushBefore": ["prepare", "smoke", "run", "codexRun"]
  },
  "commands": {"bootstrap": "pip install -r requirements.txt", "smoke": "python train.py --epochs 1", "train": "python train.py"},
  "codex": {"cwd": "."}
}
```

- `targets.<name>` — `host` (a host name from `config.json`), `remotePath` (remote project root), `condaEnv` (remote conda env).
- `sync.engine` — currently `scp-tar` (tar locally, scp upload, extract remotely); `exclude`/`pullPaths` control skipped and retrieved paths.
- `sync.pushBefore` — actions that auto-sync before running.
- `commands` — manifest commands such as `smoke`/`run`/`bootstrap`; `prepare` runs `bootstrap`.
- `codex.cwd` — Codex window working directory, relative to the project path.
