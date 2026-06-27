import React, {useEffect, useMemo, useState} from "react";
import {Box, Text, useApp, useInput, useStdout} from "ink";

import {executeAction, type ActionId} from "./action-registry.js";
import {asBooleanLenient} from "./coerce.js";
import {
  actionLabel,
  fieldLabel,
  normalizeDisplayValue,
  resolveLocale,
  t,
  type AppLocale
} from "./i18n.js";
import {LabsyncService, type Logger} from "./ops.js";
import {formatOperationResult} from "./results.js";
import {loadConversation, LabsyncError, rememberConversationSelection} from "./storage.js";
import type {AuthMode, ConversationState} from "./schemas.js";
import {runComposerCommand} from "./tui-commands.js";
import {buildEditor, createEditor, type EditorField, type EditorState} from "./tui-editors.js";
import {
  detailLines,
  getLayoutMode,
  getPalette,
  getViewport,
  isBusy,
  nextFocus,
  sliceWindow,
  type FeedEntry,
  type FeedKind,
  type FocusZone,
  type ListItem,
  type OverlayMode,
  type SectionId,
  type SelectionState,
  type ViewModel
} from "./tui-model.js";
import {FeedList, ItemList, RailView} from "./tui-views.js";

export {buildEditor, createEditor};
export type {EditorField, EditorState};
export {getLayoutMode, sliceWindow};
export type {SectionId, SelectionState, ViewModel};

type TuiProps = {service: LabsyncService; initialProject?: string};
type CommandSuggestion = {command: string; description: string};

const SECTIONS: SectionId[] = ["home", "activity", "runs", "projects", "targets", "profiles", "hosts", "telegram", "settings"];
const RUN_ACTIONS: ActionId[] = ["doctor", "prepare", "status", "smoke", "attach", "session", "shell", "codexOpen", "codexRun"];
const HOME_ACTIONS: ActionId[] = ["doctor", "prepare", "status", "smoke", "attach", "codexRun"];

function emptyViewModel(): ViewModel {
  return {
    hosts: [],
    projects: [],
    targets: [],
    profiles: [],
    jobs: {active: [], history: []},
    ui: {language: "ko", theme: "dark", showTimestamps: true},
    startup: {rememberLastProject: true, rememberLastTarget: true, defaultProject: null, defaultHost: null},
    telegram: {enabled: false, mode: "polling", botTokenEnv: "TELEGRAM_BOT_TOKEN", allowedUserIds: [], allowedChatIds: []},
    telegramDaemonStatus: "telegram stopped"
  };
}

function createFeedEntry(kind: FeedKind, title: string, lines: string[] = [], timestamp = new Date().toISOString()): FeedEntry {
  return {id: `${timestamp}-${Math.random().toString(36).slice(2, 8)}`, kind, title, lines, timestamp};
}

function messageToFeed(kind: FeedKind, message: string): FeedEntry {
  const lines = message.replace(/\r/g, "").split("\n").filter(Boolean);
  const [title, ...body] = lines.length > 0 ? lines : ["(empty)"];
  return createFeedEntry(kind, title, body);
}

async function buildViewModel(service: LabsyncService, selectedProject: string | null): Promise<ViewModel> {
  const [hosts, projects, profiles, jobs, startup, ui, telegram, telegramStatusText] = await Promise.all([
    service.listHosts(),
    service.listProjects(),
    service.listProfiles(),
    service.getJobStatus(12),
    service.getStartupSettings(),
    service.getUiSettings(),
    service.getTelegramSettings(),
    executeAction(service, "telegramDaemonStatus", {}, {authMode: "auto", logger: () => undefined}).then((result) => result.summary.status ?? "telegram stopped")
  ]);
  const projectName = selectedProject ?? startup.defaultProject ?? projects[0]?.name ?? null;
  const targets = projectName ? await service.listTargets(projectName) : [];
  return {hosts, projects, targets, profiles, jobs, ui, startup, telegram, telegramDaemonStatus: telegramStatusText};
}

function sectionLabel(locale: AppLocale, section: SectionId): string {
  if (section === "activity") {
    return locale === "ko" ? "활동" : "Activity";
  }
  return t(locale, `section.${section}` as never);
}

function sectionHint(locale: AppLocale, section: SectionId): string {
  if (section === "activity") {
    return locale === "ko" ? "앱 안내와 최근 결과 요약만 따로 봅니다." : "Review operator guidance and result summaries separately.";
  }
  return t(locale, `feed.sectionDescription.${section}` as never);
}

function homeActionLabel(locale: AppLocale, action: ActionId): string {
  if (["doctor", "prepare", "status", "smoke", "attach", "codexRun"].includes(action)) {
    return t(locale, `home.quickAction.${action}` as never);
  }
  return actionLabel(locale, action);
}

function itemList(locale: AppLocale, section: SectionId, view: ViewModel): ListItem[] {
  switch (section) {
    case "home":
      return HOME_ACTIONS.map((action) => ({id: action, label: homeActionLabel(locale, action)}));
    case "activity":
      return [];
    case "runs":
      return RUN_ACTIONS.map((action) => ({id: action, label: actionLabel(locale, action)}));
    case "projects":
      return view.projects.map((item) => ({id: item.name, label: item.name, meta: item.defaultTarget ?? t(locale, "empty.none")}));
    case "targets":
      return view.targets.map((item) => ({id: item.name, label: item.name, meta: item.host.sshAlias}));
    case "profiles":
      return view.profiles.map((item) => ({id: item.name, label: item.name, meta: actionLabel(locale, item.action)}));
    case "hosts":
      return view.hosts.map((item) => ({id: item.name, label: item.name, meta: item.sshAlias}));
    case "telegram":
      return [
        {id: "telegramDaemonStatus", label: actionLabel(locale, "telegramDaemonStatus")},
        {id: "telegramDaemonStart", label: actionLabel(locale, "telegramDaemonStart")},
        {id: "telegramDaemonStop", label: actionLabel(locale, "telegramDaemonStop")},
        {id: "config", label: actionLabel(locale, "telegramConfigGet")}
      ];
    case "settings":
      return [
        {id: "appearance", label: t(locale, "section.settings"), meta: t(locale, "label.theme")},
        {id: "startup", label: t(locale, "label.currentSelection"), meta: t(locale, "label.project")}
      ];
  }
}

function buildActionPayload(action: ActionId, selection: SelectionState, parts: string[]): Record<string, unknown> {
  if (action === "codexRun") return {project: selection.project, target: selection.target, prompt: parts.slice(2).join(" ") || "status summary"};
  if (action === "smoke") return {project: selection.project, target: selection.target, args: parts.slice(1)};
  if (action === "run") return {project: selection.project, target: selection.target, commandName: parts[1], args: parts.slice(2)};
  return {project: selection.project, target: selection.target};
}

export function buildPaletteSuggestions(locale: AppLocale, selection: SelectionState): CommandSuggestion[] {
  const project = selection.project ?? "demo";
  const target = selection.target ?? "gpu";
  return [
    {command: "/doctor", description: t(locale, "palette.doctor")},
    {command: "/prepare", description: t(locale, "palette.prepare")},
    {command: "/status", description: t(locale, "palette.status")},
    {command: "/smoke", description: t(locale, "palette.smoke")},
    {command: "/attach", description: t(locale, "palette.attach")},
    {command: "/codex run \"status summary\"", description: t(locale, "palette.codexRun")},
    {command: "/project list", description: t(locale, "palette.projectList")},
    {command: `/project select ${project}`, description: t(locale, "palette.projectSelect")},
    {command: "/target list", description: t(locale, "palette.targetList")},
    {command: `/target switch ${target}`, description: t(locale, "palette.targetSwitch")},
    {command: "/host list", description: t(locale, "palette.hostList")},
    {command: "/profile list", description: t(locale, "palette.profileList")},
    {command: "/telegram status", description: t(locale, "palette.telegramStatus")},
    {command: "/telegram start", description: t(locale, "palette.telegramStart")},
    {command: "/ui update language=ko", description: t(locale, "palette.uiLanguage")}
  ];
}

function filterSuggestions(rawCommand: string, suggestions: CommandSuggestion[]): CommandSuggestion[] {
  const input = rawCommand.trim().toLowerCase();
  if (!input.startsWith("/") && !input.startsWith(":")) return [];
  if (input === "/" || input === ":") return suggestions.slice(0, 8);
  const needle = input.slice(1);
  return suggestions.filter((item) => item.command.toLowerCase().includes(needle)).slice(0, 8);
}

function useCommandRunner(
  service: LabsyncService,
  locale: AppLocale,
  selection: SelectionState,
  view: ViewModel,
  conversation: ConversationState | null,
  authMode: AuthMode,
  password: string | null,
  appendLog: Logger,
  refresh: (overrides?: Partial<SelectionState>) => Promise<void>,
  setAuthMode: (mode: AuthMode) => void,
  setPassword: (value: string | null) => void,
  setSelection: React.Dispatch<React.SetStateAction<SelectionState>>,
  setSectionIndex: React.Dispatch<React.SetStateAction<number>>,
  setConversation: React.Dispatch<React.SetStateAction<ConversationState | null>>
) {
  const run = async (rawCommand: string): Promise<void> => {
    await runComposerCommand(rawCommand, {
      service,
      locale,
      selection,
      view,
      conversation,
      authMode,
      password,
      appendLog,
      refresh,
      setAuthMode,
      setPassword,
      setSelection,
      setSectionIndex,
      setConversation,
      isBusy,
      buildActionPayload,
      homeSectionIndex: SECTIONS.indexOf("home")
    });
  };

  return {run};
}

function Pane({title, subtitle, focused, children, width, height}: {
  title: string;
  subtitle?: string;
  focused: boolean;
  children: React.ReactNode;
  width?: number;
  height?: number;
}) {
  return (
    <Box width={width} flexGrow={width === undefined ? 1 : 0} height={height} borderStyle="round" borderColor={focused ? "cyan" : "gray"} paddingX={1} flexDirection="column">
      <Text bold color={focused ? "cyanBright" : "white"}>{title}</Text>
      {subtitle ? <Text color="gray" wrap="truncate-end">{subtitle}</Text> : null}
      {children}
    </Box>
  );
}

function LabsyncInkApp({service, initialProject}: TuiProps) {
  const {exit} = useApp();
  const {stdout} = useStdout();
  const viewport = getViewport(stdout.columns, stdout.rows);
  const [sectionIndex, setSectionIndex] = useState(0);
  const [selection, setSelection] = useState<SelectionState>({host: null, project: initialProject ?? null, target: null, profile: null});
  const [view, setView] = useState<ViewModel>(emptyViewModel());
  const [itemIndex, setItemIndex] = useState(0);
  const [feed, setFeed] = useState<FeedEntry[]>([]);
  const [command, setCommand] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>("auto");
  const [password, setPassword] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [focus, setFocus] = useState<FocusZone>("activity");
  const [overlay, setOverlay] = useState<OverlayMode>("none");
  const [inspectorOffset, setInspectorOffset] = useState(0);
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [conversation, setConversation] = useState<ConversationState | null>(null);

  const locale = useMemo(() => resolveLocale(view.ui.language), [view.ui.language]);
  const palette = useMemo(() => getPalette(view.ui.theme), [view.ui.theme]);
  const layout = getLayoutMode(viewport.columns);
  const section = SECTIONS[sectionIndex]!;
  const items = useMemo(() => itemList(locale, section, view), [locale, section, view]);
  const selectedItem = items[itemIndex] ?? null;
  const busy = isBusy(view, selection);
  const activeEntry = view.jobs.active[0];
  const latestSuccess = view.jobs.history.find((job) => job.status === "success");
  const latestFailure = view.jobs.history.find((job) => job.status === "error");

  const appendLog: Logger = (message) => {
    const kind: FeedKind = /\b(error|failed|failure)\b/i.test(message) ? "error" : "result";
    setFeed((current) => [messageToFeed(kind, message), ...current].slice(0, 40));
  };

  const pushFeed = (kind: FeedKind, title: string, lines: string[] = []) => {
    setFeed((current) => [createFeedEntry(kind, title, lines), ...current].slice(0, 40));
  };

  const refresh = async (overrides: Partial<SelectionState> = {}) => {
    const projectHint = overrides.project ?? selection.project ?? initialProject ?? null;
    const [nextView, savedConversation] = await Promise.all([
      buildViewModel(service, projectHint),
      loadConversation("tui")
    ]);
    const fallbackProject = projectHint ?? nextView.startup.defaultProject ?? nextView.projects[0]?.name ?? null;
    const targetsByProject = Object.fromEntries(
      await Promise.all(
        nextView.projects.map(async (entry) => [entry.name, await service.listTargets(entry.name)] as const)
      )
    );

    setView(nextView);
    setConversation(savedConversation);
    setSelection((current) => {
      const project = overrides.project !== undefined ? overrides.project : (current.project ?? savedConversation?.lastProject ?? fallbackProject);
      const targetSource = project ? (targetsByProject[project] ?? []) : [];
      const rememberedTarget = savedConversation?.lastProject === project ? savedConversation.lastTarget : null;
      const target = overrides.target !== undefined
        ? overrides.target
        : current.target && targetSource.some((entry) => entry.name === current.target)
          ? current.target
          : rememberedTarget && targetSource.some((entry) => entry.name === rememberedTarget)
            ? rememberedTarget
            : targetSource[0]?.name ?? null;
      const nextSelection = {
        host: overrides.host !== undefined ? overrides.host : (current.host ?? nextView.hosts[0]?.name ?? null),
        project,
        target,
        profile: overrides.profile !== undefined ? overrides.profile : (current.profile ?? nextView.profiles[0]?.name ?? null)
      };
      void rememberConversationSelection("tui", {project: nextSelection.project, target: nextSelection.target});
      return nextSelection;
    });
  };

  useEffect(() => { void refresh(); }, []);

  useEffect(() => {
    setItemIndex((current) => Math.min(current, Math.max(0, items.length - 1)));
    setInspectorOffset(0);
  }, [items.length, section]);

  useEffect(() => {
    if (layout === "wide" && overlay !== "editor") {
      setOverlay("none");
    }
  }, [layout, overlay]);

  const {run} = useCommandRunner(service, locale, selection, view, conversation, authMode, password, appendLog, refresh, setAuthMode, setPassword, setSelection, setSectionIndex, setConversation);
  const suggestions = useMemo(() => filterSuggestions(command, buildPaletteSuggestions(locale, selection)), [command, locale, selection]);
  useEffect(() => { setPaletteIndex(0); }, [command]);

  const inspectorLines = useMemo(() => detailLines(locale, section, selectedItem?.id ?? null, view, selection, authMode, password), [locale, section, selectedItem?.id, view, selection, authMode, password]);

  const activityFeed = useMemo(() => feed.slice(0, 12), [feed]);
  const recentRuns = useMemo(() => view.jobs.history.slice(0, 6).map((job) => createFeedEntry(
    job.status === "error" ? "error" : "system",
    `[${normalizeDisplayValue(locale, job.status)}] ${actionLabel(locale, job.action)} ${job.project}/${job.target}`,
    [job.detail || t(locale, "empty.none")],
    job.startedAt
  )), [locale, view.jobs.history]);

  const railRows = Math.max(6, Math.min(SECTIONS.length, viewport.rows - 18));
  const listRows = Math.max(4, layout === "narrow" ? 5 : 6);
  const timelineRows = Math.max(4, viewport.rows - (layout === "narrow" ? 24 : 22));
  const inspectorRows = Math.max(6, viewport.rows - 18);
  const railWindow = sliceWindow(SECTIONS, sectionIndex, railRows);
  const itemWindow = sliceWindow(items, itemIndex, listRows);
  const inspectorWindow = sliceWindow(inspectorLines, inspectorOffset, inspectorRows);

  const showInlineRail = layout !== "narrow";
  const showInlineInspector = layout === "wide";
  const showOverlay = editor !== null || overlay !== "none";

  const handlePrimaryAction = async (): Promise<void> => {
    if (!selectedItem) return;

    if (section === "projects") {
      setSelection((current) => ({...current, project: selectedItem.id, target: null}));
      await refresh({project: selectedItem.id, target: null});
      pushFeed("system", t(locale, "feed.selectionChanged"), [`${t(locale, "label.project")}: ${selectedItem.id}`]);
      return;
    }

    if (section === "targets") {
      setSelection((current) => ({...current, target: selectedItem.id}));
      pushFeed("system", t(locale, "feed.selectionChanged"), [`${t(locale, "label.target")}: ${selectedItem.id}`]);
      return;
    }

    if (section === "profiles") {
      setSelection((current) => ({...current, profile: selectedItem.id}));
      pushFeed("system", t(locale, "feed.selectionChanged"), [`${sectionLabel(locale, "profiles")}: ${selectedItem.id}`]);
      return;
    }

    if (section === "settings" || (section === "telegram" && selectedItem.id === "config")) {
      const nextEditor = buildEditor(section, locale, view, selection, selectedItem.id, service, appendLog, refresh);
      if (nextEditor) {
        setEditor(nextEditor);
        setOverlay("editor");
        setFocus("overlay");
      }
      return;
    }

    const action = (section === "home" || section === "runs" || section === "telegram") ? selectedItem.id as ActionId : null;
    if (!action) return;
    if (busy && ["doctor", "prepare", "status", "smoke", "run", "attach", "session", "shell", "codexOpen", "codexRun"].includes(action)) {
      pushFeed("error", t(locale, "feed.busyRejected"), [t(locale, "composer.busy", {project: selection.project ?? "-", target: selection.target ?? "-"})]);
      return;
    }
    const payload = action.startsWith("telegram") ? {} : buildActionPayload(action, selection, action === "codexRun" ? ["codex", "run", "status summary"] : [action]);
    setRunning(true);
    try {
      const result = await executeAction(service, action, payload, {authMode, password: password ?? undefined, logger: () => undefined});
      appendLog(formatOperationResult(result, {locale, includeLogs: true, showTimestamps: view.ui.showTimestamps}));
      await refresh();
    } catch (error) {
      pushFeed("error", error instanceof Error ? error.message : String(error));
    } finally {
      setRunning(false);
    }
  };

  useInput((input, key) => {
    if (key.ctrl && input === "c") { exit(); return; }

    if (editor) {
      if (key.escape) { setEditor(null); setOverlay("none"); setFocus("activity"); return; }
      if (key.tab || key.downArrow) { setEditor((current) => current ? {...current, index: (current.index + 1) % current.fields.length} : current); return; }
      if (key.upArrow) { setEditor((current) => current ? {...current, index: Math.max(0, current.index - 1)} : current); return; }
      if (key.return) {
        const values = Object.fromEntries(editor.fields.map((field) => [field.key, field.value]));
        setRunning(true);
        void editor.submit(values).catch((error: Error) => pushFeed("error", error.message)).finally(() => {
          setEditor(null);
          setOverlay("none");
          setFocus("activity");
          setRunning(false);
        });
        return;
      }
      if (key.backspace || key.delete) {
        setEditor((current) => {
          if (!current) return current;
          const fields = [...current.fields];
          fields[current.index] = {...fields[current.index]!, value: fields[current.index]!.value.slice(0, -1)};
          return {...current, fields};
        });
        return;
      }
      if (input === " " && editor.fields[editor.index]?.type === "bool") {
        setEditor((current) => {
          if (!current) return current;
          const fields = [...current.fields];
          fields[current.index] = {...fields[current.index]!, value: asBooleanLenient(fields[current.index]!.value) ? "false" : "true"};
          return {...current, fields};
        });
        return;
      }
      if (input) {
        setEditor((current) => {
          if (!current) return current;
          const fields = [...current.fields];
          fields[current.index] = {...fields[current.index]!, value: `${fields[current.index]!.value}${input}`};
          return {...current, fields};
        });
      }
      return;
    }

    if (command.length > 0) {
      if (key.escape) { setCommand(""); setHistoryIndex(null); setFocus("activity"); return; }
      if (key.tab && suggestions[paletteIndex]) { setCommand(`${suggestions[paletteIndex]!.command} `); return; }
      if ((key.upArrow || key.downArrow) && suggestions.length > 0 && (command.startsWith("/") || command.startsWith(":"))) {
        setPaletteIndex((current) => key.upArrow ? (current === 0 ? suggestions.length - 1 : current - 1) : (current + 1) % suggestions.length);
        return;
      }
      if (key.return) {
        const raw = command;
        setHistory((current) => [...current, raw].slice(-Math.max(20, view.ui.showTimestamps ? 50 : 30)));
        setHistoryIndex(null);
        setRunning(true);
        void run(raw).catch((error: LabsyncError | Error) => pushFeed("error", error.message)).finally(() => {
          setCommand("");
          setRunning(false);
          setFocus("activity");
        });
        return;
      }
      if (key.backspace || key.delete) { setCommand((current) => current.slice(0, -1)); return; }
      if (key.upArrow && history.length > 0) {
        setHistoryIndex((current) => {
          const next = current === null ? history.length - 1 : Math.max(0, current - 1);
          setCommand(history[next] ?? "");
          return next;
        });
        return;
      }
      if (key.downArrow && history.length > 0) {
        setHistoryIndex((current) => {
          if (current === null) return null;
          const next = current + 1;
          if (next >= history.length) { setCommand(""); return null; }
          setCommand(history[next] ?? "");
          return next;
        });
        return;
      }
      if (input) setCommand((current) => `${current}${input}`);
      return;
    }

    if (input === "/" || input === ":") { setCommand(input); setFocus("composer"); return; }
    if (key.escape && overlay !== "none") { setOverlay("none"); setFocus("activity"); return; }
    if (key.tab) { setFocus((current) => nextFocus(layout, overlay, current)); return; }
    if (input === "m" && layout === "narrow") { setOverlay((current) => current === "rail" ? "none" : "rail"); setFocus((current) => current === "overlay" ? "activity" : "overlay"); return; }
    if (input === "i" && layout !== "wide") { setOverlay((current) => current === "inspector" ? "none" : "inspector"); setFocus((current) => current === "overlay" ? "activity" : "overlay"); return; }
    if (input === "s") { void refresh().then(() => pushFeed("system", t(locale, "feed.refresh"))).catch((error: Error) => pushFeed("error", error.message)); return; }

    if (input === "a" || input === "e") {
      const nextEditor = buildEditor(section, locale, view, selection, selectedItem?.id ?? null, service, appendLog, refresh);
      if (nextEditor && (input === "e" || ["hosts", "projects", "targets", "profiles"].includes(section))) {
        setEditor(nextEditor);
        setOverlay("editor");
        setFocus("overlay");
      }
      return;
    }

    if (input === "d") {
      const removeAction: ActionId | null = section === "hosts" ? "hostRemove" : section === "projects" ? "projectRemove" : section === "targets" ? "targetRemove" : section === "profiles" ? "profileDelete" : null;
      if (!removeAction || !selectedItem) return;
      const payload = removeAction === "targetRemove" ? {project: selection.project, targetName: selectedItem.id} : {name: selectedItem.id};
      setRunning(true);
      void executeAction(service, removeAction, payload, {authMode: "auto", logger: () => undefined})
        .then((result) => appendLog(formatOperationResult(result, {locale, includeLogs: true, showTimestamps: view.ui.showTimestamps})))
        .catch((error: Error) => pushFeed("error", error.message))
        .finally(() => { void refresh(); setRunning(false); });
      return;
    }

    if (key.upArrow || key.downArrow) {
      const delta = key.upArrow ? -1 : 1;
      if (focus === "rail" || (focus === "overlay" && overlay === "rail")) { setSectionIndex((current) => Math.max(0, Math.min(SECTIONS.length - 1, current + delta))); setItemIndex(0); return; }
      if (focus === "activity") { setItemIndex((current) => Math.max(0, Math.min(items.length - 1, current + delta))); return; }
      if (focus === "inspector" || (focus === "overlay" && overlay === "inspector")) { setInspectorOffset((current) => Math.max(0, Math.min(Math.max(0, inspectorLines.length - inspectorRows), current + delta))); return; }
    }

    if (key.return || input === "r") {
      if (focus === "rail" || (focus === "overlay" && overlay === "rail")) {
        if (overlay === "rail") setOverlay("none");
        setFocus("activity");
        return;
      }
      void handlePrimaryAction();
      return;
    }

    if (input.trim().length > 0) { setCommand(input); setFocus("composer"); }
  }, {isActive: process.env.LABSYNC_DISABLE_INPUT !== "1"});

  const railTitle = `${t(locale, "panel.sessionRail")}${focus === "rail" || (focus === "overlay" && overlay === "rail") ? ` | ${t(locale, "status.active")}` : ""}`;
  const activityTitle = `${sectionLabel(locale, section)}${focus === "activity" ? ` | ${t(locale, "status.active")}` : ""}`;
  const inspectorTitle = `${t(locale, "panel.inspector")}${focus === "inspector" || (focus === "overlay" && overlay === "inspector") ? ` | ${t(locale, "status.active")}` : ""}`;
  const composerTitle = `${t(locale, "panel.composer")}${focus === "composer" || command.length > 0 ? ` | ${t(locale, "status.active")}` : ""}`;

  const cardLines = [
    `${t(locale, "home.currentProject")}: ${selection.project ?? t(locale, "home.noSelection")}`,
    `${t(locale, "home.currentTarget")}: ${selection.target ?? t(locale, "home.noSelection")}`,
    `${t(locale, "home.remoteReadiness")}: ${selection.project && selection.target ? t(locale, "home.ready") : t(locale, "home.needsSelection")}`,
    `${t(locale, "home.activeJob")}: ${activeEntry ? `${actionLabel(locale, activeEntry.action)} ${activeEntry.project}/${activeEntry.target}` : t(locale, "empty.none")}`,
    `${t(locale, "home.lastSuccess")}: ${latestSuccess ? `${actionLabel(locale, latestSuccess.action)} ${latestSuccess.project}/${latestSuccess.target}` : t(locale, "empty.none")}`,
    `${t(locale, "home.lastFailure")}: ${latestFailure ? `${actionLabel(locale, latestFailure.action)} ${latestFailure.project}/${latestFailure.target}` : t(locale, "empty.none")}`,
    `${t(locale, "home.telegram")}: ${normalizeDisplayValue(locale, view.telegramDaemonStatus)}`
  ];

  const activityWindow = activityFeed.slice(0, timelineRows);
  const recentRunsWindow = recentRuns.slice(0, Math.max(3, Math.min(6, timelineRows / 2)));
  const activeJobsWindow = view.jobs.active.slice(0, Math.max(3, Math.min(6, timelineRows / 2)));

  return (
    <Box flexDirection="column">
      <Box borderStyle="round" borderColor={palette.border} paddingX={1} flexDirection="column">
        <Box justifyContent="space-between">
          <Text bold color={palette.text}>{t(locale, "app.name")}</Text>
          <Text color={running ? palette.warning : busy ? palette.danger : palette.success}>{running ? t(locale, "status.running") : busy ? t(locale, "status.busy") : t(locale, "status.ready")}</Text>
        </Box>
        <Text color={palette.muted}>{t(locale, "app.tagline")}</Text>
        <Text color={palette.chip} wrap="truncate-end">{`${t(locale, "label.project")}: ${selection.project ?? t(locale, "home.noSelection")} | ${t(locale, "label.target")}: ${selection.target ?? t(locale, "home.noSelection")} | ${t(locale, "label.telegramDaemon")}: ${normalizeDisplayValue(locale, view.telegramDaemonStatus)} | ${t(locale, "label.focus")}: ${focus}`}</Text>
      </Box>

      <Box marginTop={1} flexDirection={layout === "narrow" ? "column" : "row"}>
        {showInlineRail ? (
          <Pane title={railTitle} subtitle={t(locale, "panel.selection")} focused={focus === "rail"} width={22} height={Math.max(14, viewport.rows - 14)}>
            <RailView entries={railWindow.items} start={railWindow.start} sectionIndex={sectionIndex} palette={palette} label={(entry) => sectionLabel(locale, entry)} />
            <Text color={palette.muted}> </Text>
            <Text color={palette.muted} wrap="truncate-end">{t(locale, "label.project")}: {selection.project ?? t(locale, "empty.none")}</Text>
            <Text color={palette.muted} wrap="truncate-end">{t(locale, "label.target")}: {selection.target ?? t(locale, "empty.none")}</Text>
          </Pane>
        ) : null}

        <Box flexGrow={1} marginLeft={showInlineRail ? 1 : 0}>
          <Pane title={activityTitle} subtitle={sectionHint(locale, section)} focused={focus === "activity"} height={Math.max(14, viewport.rows - 14)}>
            {section === "home" ? (
              <>
                <Text bold color={palette.text}>{t(locale, "home.summaryTitle")}</Text>
                {cardLines.map((line) => <Text key={line} color={palette.text} wrap="truncate-end">{line}</Text>)}
                <Text color={palette.muted}> </Text>
                <Text bold color={palette.text}>{t(locale, "panel.quickActions")}</Text>
                {itemWindow.items.length === 0 ? <Text color={palette.muted}>{t(locale, "empty.noItems")}</Text> : <ItemList items={itemWindow.items} start={itemWindow.start} activeIndex={itemIndex} palette={palette} />}
                <Text color={palette.muted}> </Text>
                <Text bold color={palette.text}>{t(locale, "home.lastSuccess")}</Text>
                <Text color={latestSuccess ? palette.success : palette.muted} wrap="truncate-end">
                  {latestSuccess ? `${actionLabel(locale, latestSuccess.action)} ${latestSuccess.project}/${latestSuccess.target}` : t(locale, "empty.none")}
                </Text>
                {latestSuccess?.detail ? <Text color={palette.muted} wrap="truncate-end">{latestSuccess.detail}</Text> : null}
                <Text color={palette.muted}> </Text>
                <Text bold color={palette.text}>{t(locale, "home.lastFailure")}</Text>
                <Text color={latestFailure ? palette.danger : palette.muted} wrap="truncate-end">
                  {latestFailure ? `${actionLabel(locale, latestFailure.action)} ${latestFailure.project}/${latestFailure.target}` : t(locale, "empty.none")}
                </Text>
                {latestFailure?.detail ? <Text color={palette.muted} wrap="truncate-end">{latestFailure.detail}</Text> : null}
              </>
            ) : section === "activity" ? (
              <>
                <Text bold color={palette.text}>{t(locale, "panel.activity")}</Text>
                <FeedList entries={activityWindow} palette={palette} locale={locale} showTimestamps={view.ui.showTimestamps} emptyText={t(locale, "empty.noRecentActivity")} />
              </>
            ) : section === "runs" ? (
              <>
                <Text bold color={palette.text}>{sectionLabel(locale, section)}</Text>
                {itemWindow.items.length === 0 ? <Text color={palette.muted}>{t(locale, "empty.noItems")}</Text> : <ItemList items={itemWindow.items} start={itemWindow.start} activeIndex={itemIndex} palette={palette} />}
                <Text color={palette.muted}> </Text>
                <Text bold color={palette.text}>{t(locale, "action.jobsActive")}</Text>
                {activeJobsWindow.length === 0 ? <Text color={palette.muted}>{t(locale, "empty.noItems")}</Text> : activeJobsWindow.map((job) => (
                  <Box key={job.id} flexDirection="column">
                    <Text color={palette.warning} wrap="truncate-end">{`${actionLabel(locale, job.action)} ${job.project}/${job.target}`}</Text>
                    <Text color={palette.muted} wrap="truncate-end">{job.detail || t(locale, "empty.none")}</Text>
                  </Box>
                ))}
                <Text color={palette.muted}> </Text>
                <Text bold color={palette.text}>{t(locale, "panel.timeline")}</Text>
                <FeedList entries={recentRunsWindow} palette={palette} locale={locale} showTimestamps={view.ui.showTimestamps} emptyText={t(locale, "empty.noRecentActivity")} />
              </>
            ) : (
              <>
                <Text bold color={palette.text}>{sectionLabel(locale, section)}</Text>
                {itemWindow.items.length === 0 ? <Text color={palette.muted}>{t(locale, "empty.noItems")}</Text> : <ItemList items={itemWindow.items} start={itemWindow.start} activeIndex={itemIndex} palette={palette} />}
              </>
            )}
          </Pane>
        </Box>

        {showInlineInspector ? (
          <Box marginLeft={1}>
            <Pane title={inspectorTitle} subtitle={t(locale, "label.metadata")} focused={focus === "inspector"} width={42} height={Math.max(14, viewport.rows - 14)}>
              {inspectorWindow.items.length === 0 ? <Text color={palette.muted}>{t(locale, "empty.noItems")}</Text> : inspectorWindow.items.map((line) => <Text key={line} color={palette.text} wrap="truncate-end">{line}</Text>)}
              <Text color={palette.muted}> </Text>
              <Text color={palette.muted} wrap="truncate-end">{t(locale, "composer.legacyHint")}</Text>
            </Pane>
          </Box>
        ) : null}
      </Box>

      {showOverlay ? (
        <Box marginTop={1}>
          <Pane
            title={editor ? `${t(locale, "overlay.editor")} • ${t(locale, "status.active")}` : overlay === "rail" ? `${t(locale, "overlay.menu")} • ${t(locale, "status.active")}` : `${t(locale, "overlay.inspector")} • ${t(locale, "status.active")}`}
            subtitle={editor ? editor.title : overlay === "rail" ? t(locale, "panel.sessionRail") : t(locale, "panel.inspector")}
            focused={focus === "overlay"}
            height={Math.min(12, Math.max(8, Math.floor(viewport.rows * 0.3)))}
          >
            {editor ? (
              <>
                {editor.fields.map((field, index) => <Text key={field.key} color={index === editor.index ? palette.accent : palette.text} wrap="truncate-end">{fieldLabel(locale, field.key)}: {field.value || (field.type === "bool" ? "false" : t(locale, "empty.none"))}</Text>)}
                <Text color={palette.muted}>{t(locale, "editor.help")}</Text>
              </>
            ) : overlay === "rail" ? (
              <RailView entries={railWindow.items} start={railWindow.start} sectionIndex={sectionIndex} palette={palette} label={(entry) => sectionLabel(locale, entry)} />
            ) : (
              inspectorWindow.items.map((line) => <Text key={line} color={palette.text} wrap="truncate-end">{line}</Text>)
            )}
          </Pane>
        </Box>
      ) : null}

      {command.length > 0 ? (
        <Box marginTop={1}>
          <Pane title={t(locale, "overlay.palette")} subtitle={t(locale, "composer.suggestionHint")} focused={true} height={Math.min(8, suggestions.length + 3)}>
            {suggestions.length === 0 ? <Text color={palette.muted}>{t(locale, "composer.noSuggestions")}</Text> : suggestions.map((suggestion, index) => <Text key={suggestion.command} color={index === paletteIndex ? palette.accent : palette.text} wrap="truncate-end">{index === paletteIndex ? ">" : " "} {suggestion.command}  |  {suggestion.description}</Text>)}
          </Pane>
        </Box>
      ) : null}

      <Box marginTop={1} borderStyle="round" borderColor={focus === "composer" || command.length > 0 ? palette.accent : palette.border} paddingX={1} flexDirection="column">
        <Text color={palette.muted}>{composerTitle}</Text>
        <Text color={command.startsWith("/") || command.startsWith(":") ? palette.accent : palette.text} wrap="truncate-end">{command || t(locale, command.startsWith("/") || command.startsWith(":") ? "composer.placeholder.command" : "composer.placeholder.hint")}</Text>
      </Box>

      <Text color={palette.muted} wrap="truncate-end">{t(locale, "composer.help")}</Text>
      {busy ? <Text color={palette.warning} wrap="truncate-end">{t(locale, "home.busyHint")}</Text> : null}
    </Box>
  );
}

export function launchTui(service: LabsyncService, initialProject?: string) {
  return <LabsyncInkApp service={service} initialProject={initialProject} />;
}
