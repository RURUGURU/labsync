# labsync 문제 해결

> 언어: **한국어** · [English](TROUBLESHOOTING.en.md)

## SSH key 인증이 안 될 때

```bash
export REMOTE_PASSWORD='your-password'
```

가능하면 password fallback보다 SSH key 전환을 권장한다.

## `gpu-lab` 에서 forward 충돌이 날 때

비대화형 경로(`doctor`, `prepare`, `status`, `smoke`, `run`)에서는
`ClearAllForwardings=yes` 를 사용하도록 host 설정에서 제어한다.

## `conda`가 안 잡힐 때

원격 서버에서 `conda`가 PATH에 있는지 먼저 확인한다.

## `tmux`가 없을 때

local WSL에 `tmux`를 설치한다.

## 동기화(`scp-tar`)가 실패할 때

labsync 2.0의 동기화 엔진은 `scp-tar`다. 로컬에서 프로젝트를 tar로 묶어 scp로 올린 뒤 원격에서 해제한다.

- 로컬 WSL에 `tar`와 `scp`가 있는지 확인한다(`doctor`가 함께 점검한다).
- 큰 디렉터리(`.venv`, `__pycache__`, `data`)는 `.labsync/project.json`의 `sync.exclude`에 넣어 업로드에서 제외한다.
- 결과물은 `sync.pullPaths`(예: `metrics.json`, `checkpoints`, `runs`)에 지정한 경로만 회수한다.
- 푸시는 원격 경로를 **덮어쓴다**. 원격에서만 수정한 파일이 있으면 `prepare` 전에 백업한다.
