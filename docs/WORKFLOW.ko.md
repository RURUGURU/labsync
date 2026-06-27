# labsync 운영 workflow

> 언어: **한국어** · [English](WORKFLOW.en.md)

## 기본 흐름

`doctor -> prepare -> status -> smoke -> attach -> codex`

## 권장 사용 순서

1. TUI를 실행한다.
2. `Home`에서 현재 `project/target`을 확인하거나 바꾼다.
3. `/doctor`로 원격 연결과 기본 의존성을 확인한다.
4. `/prepare`로 동기화와 원격 준비를 수행한다.
5. `/status`로 현재 상태와 최근 산출물을 확인한다.
6. `/smoke` 또는 저장한 `profile`을 실행한다.
7. 원격 세션이 필요하면 `/attach`를 사용한다.
8. Codex tmux 창이 필요하면 `/codex open` 또는 `/codex run "..."`을 사용한다.

## TUI 탐색 규칙

- `Session Rail`
  - 섹션 이동
  - 현재 선택 확인
- `Activity`
  - 빠른 실행
  - 최근 실행 타임라인
  - 현재 섹션의 항목 목록
- `Inspector`
  - 선택된 항목의 기술 상세값
- `Command palette`
  - slash command 실행
  - 추천 명령 자동완성

## 좁은 창에서의 동작

- 좁은 폭에서는 rail과 inspector를 항상 띄우지 않는다.
- `m`: 메뉴 overlay
- `i`: inspector overlay
- 기본은 activity 하나만 집중해서 본다.

## 명령 입력

공식 명령 prefix는 `/`다.

자주 쓰는 예시:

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

이전 호환용 `:` 입력도 남아 있지만, 새 흐름은 `/` 기준이다.

## 인증

- 권장: `SSH key`
- password fallback:
  - TUI 세션 메모리
  - 또는 환경변수
- Telegram은 interactive auth를 허용하지 않는다.

## 동시 실행

- 같은 `project+target`에는 작업을 queue하지 않는다.
- 이미 실행 중이면 즉시 거절하고 busy 상태를 보여준다.
