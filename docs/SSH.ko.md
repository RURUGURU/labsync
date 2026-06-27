# labsync SSH 가이드

> 언어: **한국어** · [English](SSH.en.md)

## 권장 인증 경로

- 가능하면 항상 `SSH key`를 우선 사용한다
- password auth는 임시 fallback으로만 둔다
- Telegram은 계속 non-interactive만 허용한다

## TUI 동작

- `Runs`의 원격 작업은 현재 TUI auth mode를 따른다
- password는 `REMOTE_PASSWORD`를 쓰지 않으면 현재 TUI 세션 안에서만 유지된다
- `shell`은 계속 TUI에서만 제공한다

## 권장 설정 순서

1. 대상 host에 대해 `ssh`가 되는지 먼저 확인한다.
2. 가능하면 key auth를 먼저 준비한다.
3. key auth가 아직 없으면 TUI 실행 전에 `REMOTE_PASSWORD`를 넣는다.
4. `labsync` TUI를 실행한다.
5. `Runs`에서 `doctor`를 먼저 돌린다.

## 일일 사용 흐름

- `doctor`: 연결성과 auth 상태 점검
- `prepare`: 파일 sync와 remote runtime 준비
- `status`: runtime과 artifact 상태 확인
- `smoke`: smoke command 검증
- `attach`: remote tmux shell window 열기

## 참고

- password auth는 로컬 interactive 사용 경로로만 유지한다
- background Telegram 명령은 non-interactive auth 경로가 필요하다
