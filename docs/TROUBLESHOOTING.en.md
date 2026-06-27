# labsync troubleshooting

> Language: **English** · [한국어](TROUBLESHOOTING.ko.md)

## SSH key auth fails

```bash
export REMOTE_PASSWORD='your-password'
```

Prefer moving to SSH keys for long-term use.

## Forwarding conflicts on `gpu-lab`

Non-interactive operations (`doctor`, `prepare`, `status`, `smoke`, `run`) use `ClearAllForwardings=yes` through the host config.

## `conda` is missing

Make sure `conda` is on the remote PATH.

## `tmux` is missing

Install `tmux` in local WSL.

## Sync (`scp-tar`) fails

labsync 2.0 uses the `scp-tar` engine: it tars the project locally, scp-uploads it, and extracts it remotely.

- Ensure `tar` and `scp` exist in local WSL (`doctor` checks these too).
- Exclude large directories (`.venv`, `__pycache__`, `data`) via `sync.exclude` in `.labsync/project.json`.
- Only paths in `sync.pullPaths` (e.g. `metrics.json`, `checkpoints`, `runs`) are retrieved back.
- A push **overwrites** the remote path; back up remote-only edits before `prepare`.
