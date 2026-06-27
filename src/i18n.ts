export type AppLocale = "ko" | "en";
export type LanguageSetting = "auto" | AppLocale;

type LocalizedText = {
  ko: string;
  en: string;
};

const STRINGS = {
  "app.name": {ko: "labsync", en: "labsync"},
  "app.tagline": {ko: "세션 중심 원격 작업 콘솔", en: "Session-first remote workflow console"},
  "section.home": {ko: "홈", en: "Home"},
  "section.runs": {ko: "실행", en: "Runs"},
  "section.projects": {ko: "프로젝트", en: "Projects"},
  "section.targets": {ko: "타깃", en: "Targets"},
  "section.profiles": {ko: "프로필", en: "Profiles"},
  "section.hosts": {ko: "호스트", en: "Hosts"},
  "section.telegram": {ko: "텔레그램", en: "Telegram"},
  "section.settings": {ko: "설정", en: "Settings"},
  "panel.sessionRail": {ko: "세션 레일", en: "Session Rail"},
  "panel.activity": {ko: "활동", en: "Activity"},
  "panel.inspector": {ko: "상세", en: "Inspector"},
  "panel.timeline": {ko: "최근 실행", en: "Recent runs"},
  "panel.quickActions": {ko: "빠른 실행", en: "Quick actions"},
  "panel.composer": {ko: "커맨드 팔레트", en: "Command palette"},
  "panel.selection": {ko: "현재 선택", en: "Current selection"},
  "panel.overlay": {ko: "오버레이", en: "Overlay"},
  "overlay.menu": {ko: "섹션 메뉴", en: "Section menu"},
  "overlay.inspector": {ko: "상세 보기", en: "Inspector"},
  "overlay.editor": {ko: "편집", en: "Editor"},
  "overlay.palette": {ko: "추천 명령", en: "Suggested commands"},
  "home.summaryTitle": {ko: "현재 세션", en: "Current session"},
  "home.workspace": {ko: "작업 공간", en: "Workspace"},
  "home.remoteReadiness": {ko: "원격 준비 상태", en: "Remote readiness"},
  "home.activeJob": {ko: "실행 중 작업", en: "Active job"},
  "home.lastSuccess": {ko: "최근 성공", en: "Last success"},
  "home.lastFailure": {ko: "최근 실패", en: "Last failure"},
  "home.telegram": {ko: "텔레그램", en: "Telegram"},
  "home.noSelection": {ko: "선택 필요", en: "Selection required"},
  "home.ready": {ko: "준비됨", en: "Ready"},
  "home.needsSelection": {ko: "프로젝트와 타깃을 먼저 고르세요", en: "Select a project and target first"},
  "home.currentProject": {ko: "현재 프로젝트", en: "Current project"},
  "home.currentTarget": {ko: "현재 타깃", en: "Current target"},
  "home.currentSession": {ko: "현재 세션", en: "Current session"},
  "home.busyHint": {ko: "같은 타깃에 실행 중인 작업이 있어 새 실행이 잠깁니다.", en: "New runs are blocked while the same target is active."},
  "home.quickAction.doctor": {ko: "원격 점검", en: "Doctor"},
  "home.quickAction.prepare": {ko: "준비", en: "Prepare"},
  "home.quickAction.status": {ko: "상태 확인", en: "Status"},
  "home.quickAction.smoke": {ko: "스모크", en: "Smoke"},
  "home.quickAction.attach": {ko: "세션 연결", en: "Attach"},
  "home.quickAction.codexRun": {ko: "Codex 실행", en: "Run Codex"},
  "composer.title": {ko: "커맨드 팔레트", en: "Command palette"},
  "composer.placeholder.command": {ko: "/doctor 또는 /codex run \"status summary\"", en: "/doctor or /codex run \"status summary\""},
  "composer.placeholder.hint": {ko: "예: 상태 확인해줘, prepare 돌려줘, /telegram status", en: "Examples: check status, run prepare, /telegram status"},
  "composer.mode.command": {ko: "명령", en: "command"},
  "composer.mode.hint": {ko: "안내", en: "guide"},
  "composer.help": {ko: "입력창에 / 명령이나 자연어를 입력하세요. Tab 포커스 이동, Enter 실행, Ctrl+C 종료", en: "Use slash commands or plain language here. Tab moves focus, Enter runs, Ctrl+C exits."},
  "composer.legacyHint": {ko: "이전 호환용 ':' 입력도 계속 지원합니다.", en: "Legacy ':' commands still work."},
  "composer.busy": {ko: "{project}/{target} 작업이 이미 실행 중입니다. 완료될 때까지 기다리세요.", en: "{project}/{target} is already running. Wait for it to finish."},
  "composer.savedPassword": {ko: "이번 TUI 세션 메모리에 비밀번호를 저장했습니다.", en: "Stored the password in memory for this TUI session."},
  "composer.clearedPassword": {ko: "메모리 비밀번호를 지웠습니다.", en: "Cleared the in-memory password."},
  "composer.authCurrent": {ko: "현재 인증 모드: {mode}", en: "Current auth mode: {mode}"},
  "composer.authSet": {ko: "인증 모드를 {mode}(으)로 바꿨습니다.", en: "Auth mode changed to {mode}."},
  "composer.noProject": {ko: "선택된 프로젝트가 없습니다.", en: "No project is selected."},
  "composer.unknown": {ko: "알 수 없는 명령: {command}", en: "Unknown command: {command}"},
  "composer.assistantTitle": {ko: "안내", en: "Guide"},
  "composer.assistantBody": {ko: "이 입력창은 slash command 중심으로 동작합니다.", en: "This input is slash-command first."},
  "composer.assistantSelection": {ko: "현재 선택: {project}/{target}", en: "Current selection: {project}/{target}"},
  "composer.assistantSlash": {ko: "예시: /doctor, /prepare, /status, /telegram status", en: "Examples: /doctor, /prepare, /status, /telegram status"},
  "composer.noSuggestions": {ko: "추천할 명령이 없습니다.", en: "No suggestions yet."},
  "composer.suggestionHint": {ko: "Tab으로 추천 명령을 자동완성합니다.", en: "Press Tab to autocomplete a suggestion."},
  "editor.help": {ko: "Tab/위아래 이동, 입력으로 수정, Space bool 전환, Enter 저장, Esc 취소", en: "Tab/Up/Down move, typing edits, Space toggles bool, Enter saves, Esc cancels"},
  "editor.host.add": {ko: "호스트 추가", en: "Add host"},
  "editor.host.edit": {ko: "호스트 수정", en: "Edit host"},
  "editor.project.add": {ko: "프로젝트 추가", en: "Add project"},
  "editor.project.edit": {ko: "프로젝트 수정", en: "Edit project"},
  "editor.target.add": {ko: "타깃 추가", en: "Add target"},
  "editor.target.edit": {ko: "타깃 수정", en: "Edit target"},
  "editor.profile.add": {ko: "프로필 추가", en: "Add profile"},
  "editor.profile.edit": {ko: "프로필 수정", en: "Edit profile"},
  "editor.telegram.edit": {ko: "텔레그램 설정 수정", en: "Edit Telegram settings"},
  "editor.section.appearance": {ko: "화면 설정", en: "Appearance"},
  "editor.section.startup": {ko: "시작 기본값", en: "Startup defaults"},
  "empty.none": {ko: "-", en: "-"},
  "empty.noItems": {ko: "표시할 항목이 없습니다.", en: "No items."},
  "empty.noRecentActivity": {ko: "최근 실행 내역이 없습니다.", en: "No recent activity."},
  "empty.noLogs": {ko: "원문 로그가 없습니다.", en: "No raw logs."},
  "status.ready": {ko: "준비됨", en: "ready"},
  "status.running": {ko: "실행 중", en: "running"},
  "status.busy": {ko: "바쁨", en: "busy"},
  "status.success": {ko: "성공", en: "success"},
  "status.error": {ko: "실패", en: "error"},
  "status.stopped": {ko: "중지됨", en: "stopped"},
  "status.active": {ko: "활성", en: "active"},
  "status.inactive": {ko: "비활성", en: "inactive"},
  "token.yes": {ko: "예", en: "yes"},
  "token.no": {ko: "아니오", en: "no"},
  "token.clear": {ko: "지우기", en: "clear"},
  "token.none": {ko: "없음", en: "none"},
  "label.summary": {ko: "요약", en: "Summary"},
  "label.logs": {ko: "원문 로그", en: "Raw logs"},
  "label.metadata": {ko: "메타데이터", en: "Metadata"},
  "label.project": {ko: "프로젝트", en: "Project"},
  "label.target": {ko: "타깃", en: "Target"},
  "label.host": {ko: "호스트", en: "Host"},
  "label.jobId": {ko: "작업 ID", en: "Job ID"},
  "label.session": {ko: "세션", en: "Session"},
  "label.status": {ko: "상태", en: "Status"},
  "label.startedAt": {ko: "시작", en: "Started"},
  "label.endedAt": {ko: "종료", en: "Ended"},
  "label.artifacts": {ko: "아티팩트", en: "Artifacts"},
  "label.nextSteps": {ko: "다음 단계", en: "Next steps"},
  "label.rawLogs": {ko: "원문 로그", en: "Raw logs"},
  "label.language": {ko: "언어", en: "Language"},
  "label.theme": {ko: "테마", en: "Theme"},
  "label.showTimestamps": {ko: "시간 표시", en: "Show timestamps"},
  "label.currentSelection": {ko: "현재 선택", en: "Current selection"},
  "label.authMode": {ko: "인증", en: "Auth"},
  "label.passwordState": {ko: "비밀번호", en: "Password"},
  "label.telegramDaemon": {ko: "텔레그램 데몬", en: "Telegram daemon"},
  "label.focus": {ko: "포커스", en: "Focus"},
  "label.activityFeed": {ko: "활동 피드", en: "Activity feed"},
  "label.feedHint": {ko: "최근 결과와 안내가 여기에 쌓입니다.", en: "Recent results and guidance appear here."},
  "feed.system": {ko: "시스템", en: "System"},
  "feed.result": {ko: "결과", en: "Result"},
  "feed.assistant": {ko: "안내", en: "Guide"},
  "feed.error": {ko: "오류", en: "Error"},
  "feed.selectionChanged": {ko: "선택이 바뀌었습니다.", en: "Selection changed."},
  "feed.refresh": {ko: "화면을 새로고침했습니다.", en: "View refreshed."},
  "feed.busyRejected": {ko: "같은 타깃에 실행 중인 작업이 있어 요청을 막았습니다.", en: "Blocked because the same target already has a running job."},
  "feed.sectionDescription.home": {ko: "현재 세션 상태와 마지막 결과만 봅니다.", en: "See the current session and the latest result only."},
  "feed.sectionDescription.runs": {ko: "실행 명령과 최근 실행 이력을 함께 봅니다.", en: "Run actions and review recent execution history."},
  "feed.sectionDescription.projects": {ko: "프로젝트 경로와 기본 타깃을 관리합니다.", en: "Manage project paths and default targets."},
  "feed.sectionDescription.targets": {ko: "원격 호스트, 경로, conda 환경을 관리합니다.", en: "Manage remote hosts, paths, and conda environments."},
  "feed.sectionDescription.profiles": {ko: "자주 쓰는 실행 조합을 저장합니다.", en: "Save reusable execution presets."},
  "feed.sectionDescription.hosts": {ko: "SSH 별칭과 운영 메모를 관리합니다.", en: "Manage SSH aliases and operator notes."},
  "feed.sectionDescription.telegram": {ko: "봇 설정과 데몬 상태를 관리합니다.", en: "Manage bot config and daemon status."},
  "feed.sectionDescription.settings": {ko: "언어, 테마, 시작 기본값을 바꿉니다.", en: "Change language, theme, and startup defaults."},
  "action.doctor": {ko: "원격 점검", en: "Doctor"},
  "action.prepare": {ko: "준비", en: "Prepare"},
  "action.status": {ko: "상태 확인", en: "Status"},
  "action.smoke": {ko: "스모크", en: "Smoke"},
  "action.run": {ko: "명령 실행", en: "Run"},
  "action.shell": {ko: "원격 셸", en: "Shell"},
  "action.attach": {ko: "세션 연결", en: "Attach"},
  "action.session": {ko: "세션 연결", en: "Session"},
  "action.codexOpen": {ko: "Codex 열기", en: "Open Codex"},
  "action.codexRun": {ko: "Codex 실행", en: "Run Codex"},
  "action.hostList": {ko: "호스트 목록", en: "List hosts"},
  "action.hostGet": {ko: "호스트 조회", en: "Get host"},
  "action.hostAdd": {ko: "호스트 추가", en: "Add host"},
  "action.hostUpdate": {ko: "호스트 수정", en: "Update host"},
  "action.hostRemove": {ko: "호스트 삭제", en: "Remove host"},
  "action.projectList": {ko: "프로젝트 목록", en: "List projects"},
  "action.projectGet": {ko: "프로젝트 조회", en: "Get project"},
  "action.projectAdd": {ko: "프로젝트 추가", en: "Add project"},
  "action.projectUpdate": {ko: "프로젝트 수정", en: "Update project"},
  "action.projectRemove": {ko: "프로젝트 삭제", en: "Remove project"},
  "action.targetList": {ko: "타깃 목록", en: "List targets"},
  "action.targetGet": {ko: "타깃 조회", en: "Get target"},
  "action.targetAdd": {ko: "타깃 추가", en: "Add target"},
  "action.targetUpdate": {ko: "타깃 수정", en: "Update target"},
  "action.targetRemove": {ko: "타깃 삭제", en: "Remove target"},
  "action.profileList": {ko: "프로필 목록", en: "List profiles"},
  "action.profileGet": {ko: "프로필 조회", en: "Get profile"},
  "action.profileSave": {ko: "프로필 저장", en: "Save profile"},
  "action.profileDelete": {ko: "프로필 삭제", en: "Delete profile"},
  "action.profileRun": {ko: "프로필 실행", en: "Run profile"},
  "action.startupGet": {ko: "시작 설정 조회", en: "Startup settings"},
  "action.startupUpdate": {ko: "시작 설정 수정", en: "Update startup settings"},
  "action.uiGet": {ko: "화면 설정 조회", en: "UI settings"},
  "action.uiUpdate": {ko: "화면 설정 수정", en: "Update UI settings"},
  "action.jobsList": {ko: "작업 이력", en: "Job history"},
  "action.jobsActive": {ko: "실행 중 작업", en: "Active jobs"},
  "action.sessionsList": {ko: "세션 목록", en: "Sessions"},
  "action.telegramDaemonStatus": {ko: "텔레그램 상태", en: "Telegram daemon status"},
  "action.telegramDaemonStart": {ko: "텔레그램 시작", en: "Start Telegram daemon"},
  "action.telegramDaemonStop": {ko: "텔레그램 중지", en: "Stop Telegram daemon"},
  "action.telegramConfigGet": {ko: "텔레그램 설정 조회", en: "Telegram config"},
  "action.telegramConfigUpdate": {ko: "텔레그램 설정 수정", en: "Update Telegram config"},
  "palette.primary": {ko: "추천 명령", en: "Suggested commands"},
  "palette.doctor": {ko: "현재 선택 기준으로 원격 점검을 실행합니다.", en: "Run doctor on the current selection."},
  "palette.prepare": {ko: "동기화와 원격 준비를 수행합니다.", en: "Sync files and prepare the remote runtime."},
  "palette.status": {ko: "현재 타깃의 상태와 아티팩트를 확인합니다.", en: "Check target status and recent artifacts."},
  "palette.smoke": {ko: "짧은 스모크 실행으로 기본 경로를 확인합니다.", en: "Run the smoke command for a quick health check."},
  "palette.attach": {ko: "tmux 세션 연결을 준비합니다.", en: "Prepare the tmux attach flow."},
  "palette.codexRun": {ko: "Codex 실행 창을 띄웁니다.", en: "Run Codex in the codex tmux window."},
  "palette.projectList": {ko: "등록된 프로젝트를 봅니다.", en: "Show registered projects."},
  "palette.projectSelect": {ko: "기본 작업 프로젝트를 바꿉니다.", en: "Switch the current project."},
  "palette.targetList": {ko: "현재 프로젝트의 타깃을 봅니다.", en: "Show targets for the current project."},
  "palette.targetSwitch": {ko: "현재 타깃을 바꿉니다.", en: "Switch the current target."},
  "palette.hostList": {ko: "등록된 호스트를 확인합니다.", en: "Show registered hosts."},
  "palette.profileList": {ko: "저장한 프로필을 확인합니다.", en: "Show saved profiles."},
  "palette.telegramStatus": {ko: "텔레그램 데몬 상태를 확인합니다.", en: "Check Telegram daemon status."},
  "palette.telegramStart": {ko: "텔레그램 데몬을 시작합니다.", en: "Start the Telegram daemon."},
  "palette.uiLanguage": {ko: "언어를 바꿉니다.", en: "Switch the UI language."},
  "telegram.help.title": {ko: "labsync 텔레그램 명령", en: "labsync telegram commands"},
  "telegram.help.managedBy": {ko: "봇은 TUI > Telegram 화면에서 관리합니다.", en: "The bot is managed from TUI > Telegram."},
  "telegram.help.defaultProject": {ko: "기본 프로젝트: {project}", en: "default project: {project}"},
  "telegram.help.defaultProjectUnset": {ko: "기본 프로젝트: 설정되지 않음", en: "default project: not set"},
  "telegram.unauthorized": {ko: "권한이 없습니다.", en: "Unauthorized."},
  "telegram.ready": {ko: "labsync bot 준비 완료", en: "labsync bot is ready"},
  "telegram.command.projects": {ko: "/projects", en: "/projects"},
  "telegram.command.targets": {ko: "/targets <project>", en: "/targets <project>"},
  "telegram.command.doctor": {ko: "/doctor <project> [target]", en: "/doctor <project> [target]"},
  "telegram.command.prepare": {ko: "/prepare <project> [target]", en: "/prepare <project> [target]"},
  "telegram.command.status": {ko: "/status <project> [target]", en: "/status <project> [target]"},
  "telegram.command.smoke": {ko: "/smoke <project> [target] [args...]", en: "/smoke <project> [target] [args...]"},
  "telegram.command.run": {ko: "/run <project> [target] <command> [args...]", en: "/run <project> [target] <command> [args...]"},
  "telegram.command.codexRun": {ko: "/codex_run <project> [target] <prompt...>", en: "/codex_run <project> [target] <prompt...>"},
  "telegram.command.attach": {ko: "/attach <project> [target]", en: "/attach <project> [target]"},
  "telegram.command.jobs": {ko: "/jobs", en: "/jobs"},
  "telegram.command.defaults": {ko: "/defaults", en: "/defaults"},
  "telegram.command.setDefaultProject": {ko: "/set_default_project <project|clear>", en: "/set_default_project <project|clear>"},
  "telegram.command.hostAdd": {ko: "/host_add <name> <sshAlias> [displayName]", en: "/host_add <name> <sshAlias> [displayName]"},
  "telegram.command.hostUpdate": {ko: "/host_update <name> key=value ...", en: "/host_update <name> key=value ..."},
  "telegram.command.projectAdd": {ko: "/project_add <name> <path> [defaultTarget]", en: "/project_add <name> <path> [defaultTarget]"},
  "telegram.command.targetAdd": {ko: "/target_add <project> <target> <host> <remotePath> [condaEnv]", en: "/target_add <project> <target> <host> <remotePath> [condaEnv]"},
  "telegram.command.profileSave": {ko: "/profile_save <name> <project> <action> [target] [args...]", en: "/profile_save <name> <project> <action> [target] [args...]"}
} as const satisfies Record<string, LocalizedText>;

type TranslationKey = keyof typeof STRINGS;

const FIELD_LABELS: Record<string, LocalizedText> = {
  count: {ko: "개수", en: "Count"},
  path: {ko: "경로", en: "Path"},
  defaultTarget: {ko: "기본 타깃", en: "Default target"},
  manifestExists: {ko: "매니페스트", en: "Manifest"},
  sshAlias: {ko: "SSH 별칭", en: "SSH alias"},
  displayName: {ko: "표시 이름", en: "Display name"},
  defaultRemoteRoot: {ko: "기본 원격 루트", en: "Default remote root"},
  clearAllForwardings: {ko: "포워딩 초기화", en: "Clear forwardings"},
  manualForwardNotes: {ko: "수동 포워딩 메모", en: "Manual forwarding notes"},
  notes: {ko: "메모", en: "Notes"},
  host: {ko: "호스트", en: "Host"},
  remotePath: {ko: "원격 경로", en: "Remote path"},
  condaEnv: {ko: "conda 환경", en: "Conda env"},
  project: {ko: "프로젝트", en: "Project"},
  target: {ko: "타깃", en: "Target"},
  action: {ko: "동작", en: "Action"},
  args: {ko: "인자", en: "Args"},
  defaultProject: {ko: "기본 프로젝트", en: "Default project"},
  defaultHost: {ko: "기본 호스트", en: "Default host"},
  rememberLastProject: {ko: "최근 프로젝트 기억", en: "Remember last project"},
  rememberLastTarget: {ko: "최근 타깃 기억", en: "Remember last target"},
  active: {ko: "활성", en: "Active"},
  recent: {ko: "최근", en: "Recent"},
  enabled: {ko: "사용 여부", en: "Enabled"},
  botTokenEnv: {ko: "토큰 환경변수", en: "Token env"},
  allowedUserIds: {ko: "허용 사용자 ID", en: "Allowed user ids"},
  allowedChatIds: {ko: "허용 채팅 ID", en: "Allowed chat ids"},
  status: {ko: "상태", en: "Status"},
  language: {ko: "언어", en: "Language"},
  theme: {ko: "테마", en: "Theme"},
  showTimestamps: {ko: "시간 표시", en: "Show timestamps"},
  mode: {ko: "모드", en: "Mode"}
};

export function normalizeLanguageSetting(value: unknown): LanguageSetting {
  if (value === "ko" || value === "en" || value === "auto") {
    return value;
  }
  return "auto";
}

export function resolveLocale(setting: unknown, systemLocale = Intl.DateTimeFormat().resolvedOptions().locale): AppLocale {
  const normalized = normalizeLanguageSetting(setting);
  if (normalized === "ko" || normalized === "en") {
    return normalized;
  }
  return systemLocale.toLowerCase().startsWith("ko") ? "ko" : "en";
}

export function t(locale: AppLocale, key: TranslationKey, variables?: Record<string, string | number | null | undefined>): string {
  const template = STRINGS[key]?.[locale] ?? STRINGS[key]?.en ?? key;
  if (!variables) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = variables[name];
    return value === null || value === undefined ? "" : String(value);
  });
}

function humanizeKey(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function actionLabel(locale: AppLocale, actionId: string): string {
  const label = (STRINGS as Record<string, LocalizedText | undefined>)[`action.${actionId}`];
  return label ? label[locale] : humanizeKey(actionId);
}

export function fieldLabel(locale: AppLocale, key: string): string {
  const label = FIELD_LABELS[key];
  return label ? label[locale] : humanizeKey(key);
}

export function normalizeDisplayValue(locale: AppLocale, value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") {
    return t(locale, "empty.none");
  }
  if (value === "yes") return t(locale, "token.yes");
  if (value === "no") return t(locale, "token.no");
  if (value === "running") return t(locale, "status.running");
  if (value === "success") return t(locale, "status.success");
  if (value === "error") return t(locale, "status.error");
  if (value === "ready") return t(locale, "status.ready");
  if (value === "telegram stopped") return t(locale, "status.stopped");
  return value;
}

const TIMESTAMP_FORMATTERS: Record<AppLocale, Intl.DateTimeFormat> = {
  ko: new Intl.DateTimeFormat("ko-KR", {month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"}),
  en: new Intl.DateTimeFormat("en-US", {month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"})
};

export function formatTimestamp(locale: AppLocale, value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return TIMESTAMP_FORMATTERS[locale].format(date);
}

export function telegramHelpText(locale: AppLocale, defaultProject: string | null): string {
  const lines = [
    t(locale, "telegram.help.title"),
    t(locale, "telegram.help.managedBy"),
    "",
    t(locale, "telegram.command.projects"),
    t(locale, "telegram.command.targets"),
    t(locale, "telegram.command.doctor"),
    t(locale, "telegram.command.prepare"),
    t(locale, "telegram.command.status"),
    t(locale, "telegram.command.smoke"),
    t(locale, "telegram.command.run"),
    t(locale, "telegram.command.codexRun"),
    t(locale, "telegram.command.attach"),
    t(locale, "telegram.command.jobs"),
    t(locale, "telegram.command.defaults"),
    t(locale, "telegram.command.setDefaultProject"),
    t(locale, "telegram.command.hostAdd"),
    t(locale, "telegram.command.hostUpdate"),
    t(locale, "telegram.command.projectAdd"),
    t(locale, "telegram.command.targetAdd"),
    t(locale, "telegram.command.profileSave"),
    "",
    defaultProject ? t(locale, "telegram.help.defaultProject", {project: defaultProject}) : t(locale, "telegram.help.defaultProjectUnset")
  ];
  return lines.join("\n");
}
