# labsync 설치 가이드

> 언어: **한국어** · [English](INSTALL.en.md)

labsync는 **Windows에서 실행**하는 TUI다. 원격 작업은 로컬에 설치된 `ssh`/`scp`/`tar`와
원격 호스트의 `tmux`/`conda`를 사용한다.

## 1. 요구 사항

**로컬 (Windows, labsync를 실행하는 PC)** — `doctor`가 로컬에서 점검하는 항목들이다.
- **Node.js 18 이상** (LTS 권장). `node -v`로 확인.
- **OpenSSH 클라이언트** — `ssh`, `scp`가 PATH에 있어야 한다. Windows 10/11은 *설정 → 앱 → 선택적 기능*에서 "OpenSSH 클라이언트"를 켜면 된다.
- **`tar`** — Windows 10 1803+에는 기본 포함(`C:\Windows\System32\tar.exe`). 없으면 Git for Windows의 `tar`를 PATH에 둔다.
- **`tmux`** — `attach`/`shell`/`codex` 창은 **로컬 tmux**(보통 WSL의 tmux)에서 띄운다. 이 기능을 쓰면 필요하다.
- `~/.ssh/config`에 각 호스트의 alias가 정의돼 있어야 한다(예: `Host gpu-lab` …). labsync의 `sshAlias`는 이 alias를 가리킨다.
- (선택) `codex` CLI — Codex 기능을 쓸 때만.

**원격 (실험이 도는 호스트, 보통 Linux/WSL)**
- `bash`, `conda`(Miniconda/Anaconda), `tar`가 PATH에 있어야 한다. `doctor`가 원격에서 conda/tar 존재를 확인한다.

## 2. 설치

```powershell
git clone https://github.com/RURUGURU/labsync.git
cd labsync
npm install
npm run build
.\run_labsync.ps1
```

`run_labsync.ps1`은 콘솔을 UTF-8로 맞춘 뒤 `node dist\index.js`를 실행한다. 직접 실행하려면:

```powershell
node dist/index.js
```

## 3. `node-pty` 네이티브 빌드 (Windows에서 자주 막히는 부분)

labsync는 비밀번호 기반 SSH 프롬프트 처리를 위해 `node-pty`(네이티브 모듈)를 사용한다.
`npm install` 중 `node-pty` 빌드가 실패하면 빌드 도구가 없는 경우가 대부분이다.

- **Visual Studio Build Tools** (C++ 워크로드) 또는 *Desktop development with C++* 를 설치한다.
- **Python 3** 가 PATH에 있어야 한다(node-gyp 요구).
- 위를 설치한 뒤 `npm install`을 다시 실행한다. 그래도 안 되면 `npm rebuild node-pty`.

> SSH **key 인증만** 사용한다면 PTY 비밀번호 경로는 거의 쓰이지 않지만, `node-pty`는 의존성으로
> 설치 단계에서 빌드된다.

## 4. 첫 실행 흐름

```text
/host add        # 호스트(ssh alias) 등록
/project add     # 로컬 프로젝트 경로 등록
/target add      # 타깃(host + remotePath + condaEnv) 등록
/doctor          # 로컬/원격 점검 (ssh·scp·tar·tmux·conda)
/prepare         # 코드 sync + 원격 conda 준비
/attach          # tmux 원격 창에 연결
```

설정은 `%APPDATA%/labsync/config.json`과 프로젝트별 `.labsync/project.json`에 저장된다
(자세한 포맷은 [설정 구조](CONFIG.ko.md)).

## 5. 문제 해결

- `node -v`가 18 미만 → 최신 LTS로 업데이트.
- `ssh`/`scp`/`tar`를 못 찾음 → PATH 확인(`where ssh`). `doctor` 출력의 `missing` 항목을 본다.
- `node-pty` 빌드 실패 → 위 3번(Build Tools + Python).
- 한글이 깨짐 → `run_labsync.ps1`로 실행(UTF-8 콘솔 설정 포함).
- 그 외 원격 동기화/포워딩 문제는 [문제 해결](TROUBLESHOOTING.ko.md) 참고.
