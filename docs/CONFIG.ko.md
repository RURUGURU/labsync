# labsync 설정 구조

> 언어: **한국어** · [English](CONFIG.en.md)

labsync의 모든 설정은 **TUI 화면에서 직접 편집**한다(`Hosts`, `Projects`, `Targets`,
`Profiles`, `Settings`, `Telegram`). 아래 JSON은 손으로 고칠 일은 거의 없지만, 백업·검토·문제
해결을 위한 **참고용 포맷**이다. 값은 zod 스키마(`src/schemas.ts`)로 검증된다.

설정은 두 곳에 저장된다.

```text
%APPDATA%/labsync/config.json    # 호스트 · 프로젝트 · 프로필 · UI · startup · Telegram
<프로젝트>/.labsync/project.json  # 프로젝트별 타깃 · 동기화 · 명령 매니페스트
%APPDATA%/labsync/state.json     # 작업 이력 / 활성 작업 (TUI가 관리, 직접 편집 금지)
```

> `LABSYNC_HOME` 환경변수로 설정 루트를 바꿀 수 있다(기본값: `%APPDATA%/labsync`).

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
    "vision-train": {
      "path": "/mnt/c/Users/you/work/vision-train",
      "defaultTarget": "gpu"
    }
  },
  "ui": {"language": "auto", "theme": "dark", "showTimestamps": true},
  "startup": {
    "rememberLastProject": true,
    "rememberLastTarget": true,
    "defaultProject": null,
    "defaultHost": null
  },
  "behavior": {"commandHistorySize": 50, "confirmBeforeShell": true, "confirmBeforeAttach": false},
  "profiles": {},
  "telegram": {
    "enabled": false,
    "mode": "polling",
    "botTokenEnv": "TELEGRAM_BOT_TOKEN",
    "allowedUserIds": [],
    "allowedChatIds": []
  }
}
```

### hosts.\<name>
- `sshAlias` (필수): `~/.ssh/config`에 존재하는 alias.
- `displayName`, `notes` (선택): UI 표시용.
- `defaultRemoteRoot` (선택): 타깃에 별도 경로가 없을 때 기본 원격 루트.
- `clearAllForwardingsForNonInteractive` (선택): 비대화형 SSH에서 `ClearAllForwardings=yes` 사용.
- `manualForwardNotes` (선택): 수동 포트 포워딩 메모.

### projects.\<name>
- `path` (필수): 로컬 프로젝트 경로(절대 경로 또는 repo 기준 상대 경로).
- `defaultTarget` (선택): 타깃 미지정 시 사용할 기본 타깃.

### ui / startup / behavior
- `ui.language`: `ko` · `en` · `auto`(시스템 로케일). `ui.theme`: `dark` · `light` · `system`. `ui.showTimestamps`: 타임스탬프 표시.
- `startup.*`: 마지막 프로젝트/타깃 기억, 기본 프로젝트/호스트.
- `behavior.*`: 명령 히스토리 크기, shell/attach 전 확인 여부.

### telegram
- `enabled`, `mode`(`polling`), `botTokenEnv`(토큰을 읽을 환경변수 이름), `allowedUserIds`/`allowedChatIds`(화이트리스트).
- **토큰 자체는 저장하지 않는다.** `TELEGRAM_BOT_TOKEN` 같은 환경변수로만 읽는다.

## 2. `<프로젝트>/.labsync/project.json`

프로젝트별 원격 매니페스트(타깃, 동기화, 명령).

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
  "commands": {
    "bootstrap": "pip install -r requirements.txt",
    "smoke": "python train.py --epochs 1",
    "train": "python train.py"
  },
  "codex": {"cwd": "."}
}
```

- `targets.<name>`: `host`(`config.json`의 host 이름), `remotePath`(원격 프로젝트 루트), `condaEnv`(원격 conda 환경).
- `sync.engine`: 현재 `scp-tar`(로컬에서 tar로 묶어 scp 업로드 후 원격에서 해제). `exclude`/`pullPaths`로 제외·회수 경로 지정.
- `sync.pushBefore`: 실행 전에 자동으로 동기화할 액션 목록.
- `commands`: `smoke`/`run`/`bootstrap` 등 매니페스트 명령. `prepare`는 `bootstrap`을 실행한다.
- `codex.cwd`: Codex 창의 작업 디렉터리(프로젝트 경로 기준 상대).
