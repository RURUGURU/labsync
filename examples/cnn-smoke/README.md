# cnn-smoke example

This is the canonical CNN smoke example for validating the current `labsync` TUI workflow.

## Layout

- `train.py`: 1 epoch CPU smoke trainer
- `.labsync/project.json`: current project manifest
- `requirements.txt`: reference package list

## Recommended usage

1. Launch `labsync` TUI.
2. Select project `cnn-smoke`.
3. Select target `gpu`.
4. Run `doctor`.
5. Run `prepare`.
6. Run `smoke`.
7. Use `attach` if you want the remote tmux shell window.

## Password auth

If SSH key auth is not ready yet, set `REMOTE_PASSWORD` before launching the TUI or store the password only in the current TUI session.
