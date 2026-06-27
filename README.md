<div align="center">
  <img src="docs/assets/labsync-banner.svg" alt="labsync banner" width="100%">

  <h1>labsync</h1>

  <p>
    <strong>Windows에서 SSH로 원격 랩에 코드를 sync 하고 실험을 운영하는 세션 중심 TUI 콘솔</strong><br/>
    <code>sync(scp-tar)</code> · <code>ssh</code> · <code>tmux</code> · <code>conda</code> · <code>Codex</code> · <code>Telegram</code> 를 키보드 하나로
  </p>

  <p>
    <a href="#3분-시작"><strong>빠른 시작</strong></a>
    ·
    <a href="docs/INSTALL.ko.md"><strong>설치</strong></a>
    ·
    <a href="docs/WORKFLOW.ko.md"><strong>워크플로</strong></a>
    ·
    <a href="docs/CONFIG.ko.md"><strong>설정</strong></a>
    ·
    <a href="docs/SSH.ko.md"><strong>SSH</strong></a>
    ·
    <a href="docs/TROUBLESHOOTING.ko.md"><strong>문제 해결</strong></a>
    ·
    <a href="README.en.md"><strong>English</strong></a>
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

## 무엇인가

**labsync**는 이름 그대로 **lab + sync**다. 핵심은 *Windows*에서 원격 GPU/실험 장비로 **SSH 기반
코드 동기화(sync)** 를 돌리는 것이다.

```text
로컬 코드  --(SSH / scp-tar push)-->  원격 랩에서 실행(conda · tmux · Codex)  --(pull)-->  결과 아티팩트
```

상용 SSH 클라이언트가 "접속(터미널 한 칸)"에 머문다면, labsync는 **"실험 1회를 끝까지 돌리는 운영
루프"** 전체를 Windows 한 화면에서 처리한다. `tar`로 묶어 `scp`로 올리고(`sync.pushBefore`), 원격에서
`conda` 환경을 준비해 실행하고, `metrics.json`·`checkpoints`·`runs` 같은 결과만 다시 회수
(`sync.pullPaths`)하는 흐름을 — 매번 명령을 외우지 않고 `/`-커맨드 팔레트로 재현한다. 원격 셸·Codex는
`tmux` 창으로, 원격 제어는 Telegram bot으로 같은 화면(`TUI > Telegram`)에서 켜고 끈다.

핵심 약속은 단순하다.

```text
하나의 동기화 : tar + scp 로 push, 지정한 결과만 pull (engine = scp-tar)
하나의 TUI   : Session Rail(섹션) + Activity(피드) + Inspector(상세) + Command palette
하나의 흐름   : doctor -> prepare -> status -> smoke -> attach -> codex
하나의 입력   : / 커맨드 (자연어 힌트와 ':' 레거시 입력도 지원)
```

프로젝트·타깃·호스트·프로필을 한 번 등록해 두면, 같은 타깃에 대한 sync→doctor→prepare→smoke→attach가
한 줄 명령으로 재현된다.

## 왜 TUI 하나인가

원격 실험은 보통 여러 도구(터미널 여러 개, SSH config, tmux 명령, conda 활성화, 파일 동기화
스크립트)로 흩어진다. labsync는 그 운영 표면을 **하나의 화면 + 하나의 명령 규칙**으로 모은다.

- 같은 타깃에 작업이 실행 중이면 **잠금(lock)** 으로 충돌을 막는다.
- 모든 실행은 `state.json`에 작업 이력으로 남아 `Home`/`Runs`에서 바로 보인다.
- 좁은 터미널에서는 패널을 억지로 유지하지 않고 **overlay 단일 컬럼**으로 접힌다.
- `ui.language`, `ui.theme`, `ui.showTimestamps`가 실제 화면에 그대로 반영된다(한국어/English).

## 어떻게 동작하나

```mermaid
flowchart LR
  User["운영자"] --> TUI["labsync TUI<br/>Session Rail · Activity · Inspector · /command"]
  TUI --> Reg["Action Registry<br/>zod 인자 검증 + 실행기 (단일 진실원)"]
  Reg --> Svc["LabsyncService<br/>config / manifest / host / project / target CRUD"]
  Reg --> WF["RemoteWorkflow<br/>doctor · prepare · status · smoke · attach · codex"]
  WF --> CB["command-builders<br/>ssh / scp / tar / tmux 인자 생성"]
  WF --> Remote["원격 호스트 (WSL / Linux + conda + tmux)"]
  TUI -. "TUI > Telegram 에서 관리" .-> TG["Telegram daemon<br/>백그라운드 worker"]
  TG --> Reg
```

`Action Registry`가 모든 동작의 단일 진실원이다. 각 액션은 zod 인자 스키마와 실행기를 함께 갖고,
**TUI와 Telegram bot이 같은 레지스트리**를 통해 동작한다. 원격 부작용(ssh/tmux/conda/scp)은
`RemoteWorkflow`가, 설정/매니페스트 CRUD는 `LabsyncService`가 담당한다. 설정·상태는 공개 계약을 유지한다.

```text
%APPDATA%/labsync/config.json    # 호스트·프로젝트·프로필·UI·Telegram 설정
.labsync/project.json            # 프로젝트별 타깃·동기화·명령 매니페스트
%APPDATA%/labsync/state.json     # 작업 이력 / 활성 작업 (lock 기반 원자적 갱신)
```

## 실제 TUI 화면

> 아래 이미지는 mockup이 아니라 실제 ink 컴포넌트를 렌더링해 캡처한 프레임이다
> (`npm run capture:screens`).

<div align="center">
  <img src="docs/assets/screenshots/labsync-home-ko-wide.svg" alt="labsync 홈 화면 (한국어, wide)" width="100%">
</div>

<table>
  <tr>
    <td width="62%"><img src="docs/assets/screenshots/labsync-home-en-wide.svg" alt="labsync home (English)" width="100%"></td>
    <td width="38%"><img src="docs/assets/screenshots/labsync-home-narrow.svg" alt="labsync narrow / responsive" width="100%"></td>
  </tr>
  <tr>
    <td align="center"><sub>같은 화면, English (<code>ui.language = en</code>)</sub></td>
    <td align="center"><sub>좁은 터미널 → 단일 컬럼 overlay</sub></td>
  </tr>
</table>

## 3분 시작

```powershell
npm install
npm run build
.\run_labsync.ps1
```

직접 실행도 가능하다.

```powershell
node dist/index.js
```

첫 화면에서 가장 짧은 흐름은 아래다.

```text
/host add        -> 호스트(ssh alias) 등록
/project add     -> 프로젝트 경로 등록
/target add      -> 타깃(host + remotePath + condaEnv) 등록
/doctor          -> 원격 점검
/prepare         -> 동기화 + 원격 준비
/attach          -> tmux 원격 창에 연결
```

> 요구사항·문제 해결을 포함한 자세한 설치는 [설치 가이드](docs/INSTALL.ko.md)를 참고한다.
> 개발 모드: `npm run dev` (tsx로 소스 직접 실행) · 테스트: `npm test` (vitest, 43개)

## TUI에서 되는 것

| 섹션 | 내용 |
| --- | --- |
| **Home** | 현재 `project/target`, 원격 준비 상태, 최근 성공/실패, 활성 작업, Telegram daemon 상태 |
| **Runs** | `doctor` · `prepare` · `status` · `smoke` · `attach` · `session` · `shell` · `codexOpen` · `codexRun` |
| **Projects / Targets / Hosts / Profiles** | 추가 · 수정 · 삭제 · 상세 보기 |
| **Telegram** | daemon `start/stop/status`, whitelist · token env · enabled 설정 |
| **Settings** | 언어 · 테마 · timestamp · startup 기본값 |

## 입력 · 인증 정책

- 기본 입력은 하단 **Command palette**, 공식 prefix는 `/` (예: `/doctor`, `/telegram status`, `/project list`).
- 이전 호환용 `:` 입력도 계속 지원하지만 기본 흐름은 `/`.
- 권장 인증은 **SSH key**. password fallback은 현재 TUI 세션 메모리 또는 환경변수(`REMOTE_PASSWORD`)
  기반으로만 동작하고, Telegram 경로는 항상 non-interactive 전용이다.

## 아키텍처 (`src/`)

- `index.ts` — 진입점, ink TUI 부팅
- `tui.tsx` + `tui-commands.ts` / `tui-editors.ts` / `tui-views.tsx` / `tui-model.ts` — TUI 앱, `/`-라우터, 편집기, 뷰 컴포넌트, 순수 헬퍼
- `action-registry.ts` — 모든 액션의 단일 진실원 (zod 스키마 + 실행기), TUI·Telegram 공용
- `ops.ts` (`LabsyncService`) + `workflow.ts` (`RemoteWorkflow`) — 설정 CRUD vs 원격 SSH/tmux/conda/scp 오케스트레이션
- `command-builders.ts` / `process-runner.ts` / `tmux.ts` / `job-state.ts` — 순수 명령 빌더, 서브프로세스 러너, tmux 제어, 락 기반 작업 상태
- `telegram.ts` + `telegram-daemon.ts` + `conversation.ts` — grammy 봇, 백그라운드 데몬, 자연어 의도 해석
- `storage.ts` / `schemas.ts` / `i18n.ts` / `results.ts` / `coerce.ts` — JSON 영속화(락 기반), zod 스키마, 다국어, 결과 포맷팅, 입력 보정

> 주요 모듈만 표기. 이 외에 워커 진입점(`pty-command.ts` · `remote-shell-worker.ts` · `telegram-worker.ts`)과
> 소형 헬퍼(`runtime.ts` · `module-paths.ts` · `command-parser.ts` · `service-types.ts` · `pty-helpers.ts`)가 `src/`에 있다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [docs/INSTALL.ko.md](docs/INSTALL.ko.md) | 설치 · 요구사항 · node-pty 빌드 |
| [docs/WORKFLOW.ko.md](docs/WORKFLOW.ko.md) | 운영 워크플로 (doctor → … → codex) |
| [docs/CONFIG.ko.md](docs/CONFIG.ko.md) | config.json / project.json 설정 구조 |
| [docs/SSH.ko.md](docs/SSH.ko.md) | SSH alias · 포워딩 가이드 |
| [docs/TROUBLESHOOTING.ko.md](docs/TROUBLESHOOTING.ko.md) | 자주 겪는 문제 해결 |
| [README.en.md](README.en.md) | English guide |

## 저장소 구조

```text
src/    TypeScript 소스 (TUI · action registry · service · workflow · telegram · storage)
dist/        tsc 빌드 산출물 (gitignored)
tests/       vitest 스위트 (43개)
scripts/     스크린샷 캡처 파이프라인 (capture-screenshots / ansi-to-svg)
docs/        한국어/English 문서 + 배너/스크린샷 에셋
examples/    cnn-smoke 합성 예시 프로젝트
```

## 안전 고지

- 모든 설정(호스트·프로젝트·타깃·프로필)은 런타임 설정 `%APPDATA%/labsync/config.json`과
  프로젝트별 `.labsync/project.json`에서 관리되며, **TUI 화면에서 직접 편집**한다. 저장소에는 개인 설정을 커밋하지 않는다.
- Telegram bot token은 저장소에 두지 않고 환경변수(`TELEGRAM_BOT_TOKEN`)로만 읽는다.
- 저장소를 공개로 전환하기 전에는 개인 호스트 정보·토큰이 커밋/히스토리에 남지 않았는지 확인한다.

## License

[MIT](LICENSE) © RURUGURU
