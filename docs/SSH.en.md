# labsync SSH guide

> Language: **English** · [한국어](SSH.ko.md)

## Recommended auth path

- use `SSH key` whenever possible
- keep password auth as a temporary fallback
- Telegram remains non-interactive only

## TUI behavior

- remote actions in `Runs` use the current TUI auth mode
- password auth is kept only in the current TUI session unless you set `REMOTE_PASSWORD`
- `shell` stays available only from the TUI

## Recommended setup

1. Make sure `ssh` works for the target host.
2. Prefer key auth first.
3. If key auth is not ready, export `REMOTE_PASSWORD` before starting the TUI.
4. Launch `labsync`.
5. Run `doctor` from `Runs`.

## Daily usage

- `doctor` validates connectivity and auth
- `prepare` syncs files and prepares the remote runtime
- `status` shows runtime and artifact state
- `smoke` validates the target with the smoke command
- `attach` opens the remote tmux shell window

## Notes

- password auth is still supported for local interactive usage
- background Telegram commands require a non-interactive auth path
