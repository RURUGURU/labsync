import {actionLabel, fieldLabel, normalizeDisplayValue, t, type AppLocale} from "./i18n.js";
import {type HostSummary, type ProjectSummary, type TargetSummary} from "./ops.js";
import type {AuthMode, Profile, StartupSettings, StateJob, TelegramSettings, UiSettings} from "./schemas.js";

export type SectionId = "home" | "activity" | "runs" | "projects" | "targets" | "profiles" | "hosts" | "telegram" | "settings";
export type FocusZone = "rail" | "activity" | "inspector" | "composer" | "overlay";
export type OverlayMode = "none" | "rail" | "inspector" | "editor";
export type FeedKind = "system" | "result" | "guide" | "error";
export type LayoutMode = "wide" | "medium" | "narrow";

export type SelectionState = {host: string | null; project: string | null; target: string | null; profile: string | null};

export type ViewModel = {
  hosts: HostSummary[];
  projects: ProjectSummary[];
  targets: TargetSummary[];
  profiles: Array<{name: string} & Profile>;
  jobs: {active: StateJob[]; history: StateJob[]};
  ui: UiSettings;
  startup: StartupSettings;
  telegram: TelegramSettings;
  telegramDaemonStatus: string;
};

export type Palette = {text: string; muted: string; accent: string; success: string; warning: string; danger: string; border: string; chip: string};
export type ListItem = {id: string; label: string; meta?: string};
export type FeedEntry = {id: string; kind: FeedKind; title: string; lines: string[]; timestamp: string};

export function getPalette(theme: UiSettings["theme"]): Palette {
  const mode = theme === "system" ? "dark" : theme;
  return mode === "light"
    ? {text: "black", muted: "gray", accent: "blue", success: "green", warning: "yellow", danger: "red", border: "gray", chip: "cyan"}
    : {text: "white", muted: "gray", accent: "cyanBright", success: "greenBright", warning: "yellowBright", danger: "redBright", border: "gray", chip: "blueBright"};
}

export function getLayoutMode(width: number): LayoutMode {
  if (width >= 150) return "wide";
  if (width >= 110) return "medium";
  return "narrow";
}

export function sliceWindow<T>(items: T[], cursor: number, size: number): {start: number; items: T[]} {
  if (size <= 0 || items.length === 0) {
    return {start: 0, items: []};
  }
  const maxStart = Math.max(0, items.length - size);
  const start = Math.max(0, Math.min(maxStart, cursor - Math.floor(size / 2)));
  return {start, items: items.slice(start, start + size)};
}

export function getViewport(columns: number | undefined, rows: number | undefined): {columns: number; rows: number} {
  const envColumns = Number.parseInt(process.env.LABSYNC_TUI_COLUMNS ?? "", 10);
  const envRows = Number.parseInt(process.env.LABSYNC_TUI_ROWS ?? "", 10);
  return {
    columns: Number.isFinite(envColumns) ? envColumns : (columns ?? 140),
    rows: Number.isFinite(envRows) ? envRows : (rows ?? 40)
  };
}

export function isBusy(view: ViewModel, selection: SelectionState): boolean {
  return Boolean(selection.project && selection.target && view.jobs.active.some((job) => job.project === selection.project && job.target === selection.target));
}

export function focusOrder(layout: LayoutMode, overlay: OverlayMode): FocusZone[] {
  if (overlay !== "none") return ["overlay", "composer", "activity"];
  if (layout === "wide") return ["rail", "activity", "inspector", "composer"];
  if (layout === "medium") return ["rail", "activity", "composer"];
  return ["activity", "composer"];
}

export function nextFocus(layout: LayoutMode, overlay: OverlayMode, current: FocusZone): FocusZone {
  const order = focusOrder(layout, overlay);
  const index = order.indexOf(current);
  if (index === -1) return order[0] ?? "activity";
  return order[(index + 1) % order.length] ?? "activity";
}

export function detailLines(locale: AppLocale, section: SectionId, item: string | null, view: ViewModel, selection: SelectionState, authMode: AuthMode, password: string | null): string[] {
  const latestSuccess = view.jobs.history.find((job) => job.status === "success");
  const latestFailure = view.jobs.history.find((job) => job.status === "error");
  const latestActive = view.jobs.active[0];

  if (section === "home") {
    return [
      `${t(locale, "home.currentProject")}: ${selection.project ?? t(locale, "home.noSelection")}`,
      `${t(locale, "home.currentTarget")}: ${selection.target ?? t(locale, "home.noSelection")}`,
      `${t(locale, "home.remoteReadiness")}: ${selection.project && selection.target ? t(locale, "home.ready") : t(locale, "home.needsSelection")}`,
      `${t(locale, "home.activeJob")}: ${latestActive ? `${actionLabel(locale, latestActive.action)} ${latestActive.project}/${latestActive.target}` : t(locale, "empty.none")}`,
      `${t(locale, "home.lastSuccess")}: ${latestSuccess ? `${actionLabel(locale, latestSuccess.action)} ${latestSuccess.project}/${latestSuccess.target}` : t(locale, "empty.none")}`,
      `${t(locale, "home.lastFailure")}: ${latestFailure ? `${actionLabel(locale, latestFailure.action)} ${latestFailure.project}/${latestFailure.target}` : t(locale, "empty.none")}`,
      `${t(locale, "label.telegramDaemon")}: ${normalizeDisplayValue(locale, view.telegramDaemonStatus)}`,
      `${t(locale, "label.authMode")}: ${authMode}`,
      `${t(locale, "label.passwordState")}: ${password ? t(locale, "status.active") : t(locale, "status.inactive")}`
    ];
  }

  if (section === "activity") {
    const lines = [
      `${t(locale, "action.jobsActive")}: ${view.jobs.active.length}`,
      `${t(locale, "panel.timeline")}: ${view.jobs.history.length}`
    ];
    const latest = view.jobs.history.slice(0, 4).map((job) => `${actionLabel(locale, job.action)} ${job.project}/${job.target}`);
    return [...lines, ...latest];
  }

  if (section === "projects") {
    const project = view.projects.find((entry) => entry.name === item);
    return project ? [
      `${fieldLabel(locale, "path")}: ${project.path}`,
      `${fieldLabel(locale, "defaultTarget")}: ${normalizeDisplayValue(locale, project.defaultTarget)}`,
      `${fieldLabel(locale, "manifestExists")}: ${project.manifestExists ? t(locale, "token.yes") : t(locale, "token.no")}`
    ] : [t(locale, "empty.noItems")];
  }

  if (section === "targets") {
    const target = view.targets.find((entry) => entry.name === item);
    return target ? [
      `${t(locale, "label.host")}: ${target.host.sshAlias}`,
      `${fieldLabel(locale, "remotePath")}: ${target.remotePath}`,
      `${fieldLabel(locale, "condaEnv")}: ${target.condaEnv}`
    ] : [t(locale, "empty.noItems")];
  }

  if (section === "profiles") {
    const profile = view.profiles.find((entry) => entry.name === item);
    return profile ? [
      `${t(locale, "label.project")}: ${profile.project}`,
      `${t(locale, "label.target")}: ${normalizeDisplayValue(locale, profile.target)}`,
      `${fieldLabel(locale, "action")}: ${actionLabel(locale, profile.action)}`,
      `${fieldLabel(locale, "args")}: ${profile.args.join(" ") || t(locale, "empty.none")}`
    ] : [t(locale, "empty.noItems")];
  }

  if (section === "hosts") {
    const host = view.hosts.find((entry) => entry.name === item);
    return host ? [
      `${fieldLabel(locale, "sshAlias")}: ${host.sshAlias}`,
      `${fieldLabel(locale, "displayName")}: ${host.displayName || t(locale, "empty.none")}`,
      `${fieldLabel(locale, "defaultRemoteRoot")}: ${normalizeDisplayValue(locale, host.defaultRemoteRoot)}`,
      `${fieldLabel(locale, "manualForwardNotes")}: ${host.manualForwardNotes || t(locale, "empty.none")}`,
      `${fieldLabel(locale, "notes")}: ${host.notes || t(locale, "empty.none")}`
    ] : [t(locale, "empty.noItems")];
  }

  if (section === "telegram") {
    return [
      `${t(locale, "label.telegramDaemon")}: ${normalizeDisplayValue(locale, view.telegramDaemonStatus)}`,
      `${fieldLabel(locale, "enabled")}: ${view.telegram.enabled ? t(locale, "token.yes") : t(locale, "token.no")}`,
      `${fieldLabel(locale, "botTokenEnv")}: ${view.telegram.botTokenEnv}`,
      `${fieldLabel(locale, "allowedUserIds")}: ${view.telegram.allowedUserIds.join(", ") || t(locale, "empty.none")}`,
      `${fieldLabel(locale, "allowedChatIds")}: ${view.telegram.allowedChatIds.join(", ") || t(locale, "empty.none")}`
    ];
  }

  if (section === "settings") {
    return item === "appearance"
      ? [
        `${t(locale, "label.language")}: ${view.ui.language}`,
        `${t(locale, "label.theme")}: ${view.ui.theme}`,
        `${t(locale, "label.showTimestamps")}: ${view.ui.showTimestamps ? t(locale, "token.yes") : t(locale, "token.no")}`
      ]
      : [
        `${fieldLabel(locale, "defaultProject")}: ${normalizeDisplayValue(locale, view.startup.defaultProject)}`,
        `${fieldLabel(locale, "defaultHost")}: ${normalizeDisplayValue(locale, view.startup.defaultHost)}`,
        `${fieldLabel(locale, "rememberLastProject")}: ${view.startup.rememberLastProject ? t(locale, "token.yes") : t(locale, "token.no")}`,
        `${fieldLabel(locale, "rememberLastTarget")}: ${view.startup.rememberLastTarget ? t(locale, "token.yes") : t(locale, "token.no")}`
      ];
  }

  return [
    `${t(locale, "label.project")}: ${selection.project ?? t(locale, "home.noSelection")}`,
    `${t(locale, "label.target")}: ${selection.target ?? t(locale, "home.noSelection")}`,
    `${t(locale, "label.status")}: ${isBusy(view, selection) ? t(locale, "status.busy") : t(locale, "status.ready")}`
  ];
}
