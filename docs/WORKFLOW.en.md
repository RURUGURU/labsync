# labsync workflow

> Language: **English** · [한국어](WORKFLOW.ko.md)

## Canonical flow

`doctor -> prepare -> status -> smoke -> attach -> codex`

## Recommended operator flow

1. Launch the TUI.
2. Use `Home` to confirm or switch the current `project/target`.
3. Run `/doctor` to verify remote connectivity and local prerequisites.
4. Run `/prepare` to sync files and prepare the remote runtime.
5. Run `/status` to inspect the current state and recent artifacts.
6. Run `/smoke` or a saved `profile`.
7. Use `/attach` if you need a remote tmux session.
8. Use `/codex open` or `/codex run "..."` when you want the Codex tmux window.

## TUI navigation model

- `Session Rail`
  - move between sections
  - see the current selection
- `Activity`
  - quick actions
  - recent execution timeline
  - list for the current section
- `Inspector`
  - technical details for the selected item
- `Command palette`
  - slash-command execution
  - command suggestions and autocomplete

## Narrow terminal behavior

- narrow widths do not keep all panes visible at once
- `m`: open the menu overlay
- `i`: open the inspector overlay
- the main focus stays on the activity pane

## Command input

The official command prefix is `/`.

Common examples:

- `/doctor`
- `/prepare`
- `/status`
- `/smoke`
- `/attach`
- `/codex run "status summary"`
- `/project list`
- `/project select demo`
- `/target list`
- `/target switch gpu`
- `/telegram status`

Legacy `:` commands still work, but `/` is the default path.

## Auth

- recommended: `SSH key`
- password fallback:
  - in-memory TUI session
  - or environment-based input
- Telegram does not allow interactive auth

## Concurrency

- overlapping jobs on the same `project+target` are not queued
- the UI rejects them immediately and shows a busy state
