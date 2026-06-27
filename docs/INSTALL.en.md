# labsync installation

> Language: **English** · [한국어](INSTALL.ko.md)

labsync is a TUI you **run on Windows**. Remote work uses your local `ssh`/`scp`/`tar`
and the remote host's `tmux`/`conda`.

## 1. Requirements

**Local (the Windows PC running labsync)** — these are what `doctor` probes locally.
- **Node.js 18+** (LTS recommended) — check with `node -v`.
- **OpenSSH client** — `ssh` and `scp` on PATH. On Windows 10/11 enable it via *Settings → Apps → Optional features → OpenSSH Client*.
- **`tar`** — bundled on Windows 10 1803+ (`C:\Windows\System32\tar.exe`); otherwise put Git for Windows' `tar` on PATH.
- **`tmux`** — `attach`/`shell`/`codex` windows run in your **local tmux** (usually WSL's tmux). Needed if you use them.
- A `~/.ssh/config` entry per host (e.g. `Host gpu-lab` …). labsync's `sshAlias` points at that alias.
- (Optional) the `codex` CLI — only for the Codex features.

**Remote (the experiment host, usually Linux/WSL)**
- `bash`, `conda` (Miniconda/Anaconda), and `tar` on PATH — `doctor` checks conda/tar remotely.

## 2. Install

```powershell
git clone https://github.com/RURUGURU/labsync.git
cd labsync
npm install
npm run build
.\run_labsync.ps1
```

`run_labsync.ps1` sets the console to UTF-8 and launches `node dist\index.js`. Or run directly:

```powershell
node dist/index.js
```

## 3. `node-pty` native build (the common Windows snag)

labsync uses `node-pty` (a native module) to drive password SSH prompts. If `npm install`
fails building `node-pty`, you're missing build tooling:

- Install **Visual Studio Build Tools** with the *Desktop development with C++* workload.
- Ensure **Python 3** is on PATH (node-gyp needs it).
- Re-run `npm install`; if it still fails, `npm rebuild node-pty`.

> If you only use **SSH key auth**, the PTY password path is rarely exercised — but `node-pty`
> is still built at install time as a dependency.

## 4. First run

```text
/host add        # register a host (ssh alias)
/project add     # register a local project path
/target add      # register a target (host + remotePath + condaEnv)
/doctor          # check local/remote (ssh·scp·tar·tmux·conda)
/prepare         # sync code + prepare remote conda
/attach          # attach the tmux remote window
```

Settings are stored in `%APPDATA%/labsync/config.json` and per-project `.labsync/project.json`
(format in [CONFIG](CONFIG.en.md)).

## 5. Troubleshooting

- `node -v` below 18 → update to the latest LTS.
- `ssh`/`scp`/`tar` not found → check PATH (`where ssh`); inspect `missing` entries in `doctor`.
- `node-pty` build failure → see section 3 (Build Tools + Python).
- Garbled Korean → launch via `run_labsync.ps1` (sets a UTF-8 console).
- Remote sync/forwarding issues → see [TROUBLESHOOTING](TROUBLESHOOTING.en.md).
