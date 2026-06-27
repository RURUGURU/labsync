import {executeAction} from "./action-registry.js";
import {asBooleanLenient, asNullableLenient, parseNumberList} from "./coerce.js";
import {t, type AppLocale} from "./i18n.js";
import {type ExecutionContext, type LabsyncService, type Logger} from "./ops.js";
import {formatOperationResult} from "./results.js";
import type {Profile} from "./schemas.js";
import type {SectionId, SelectionState, ViewModel} from "./tui.js";

export type EditorField = {key: string; label: string; type: "text" | "bool"; value: string};
export type EditorState = {title: string; fields: EditorField[]; index: number; submit: (values: Record<string, string>) => Promise<void>};

export function createEditor(fields: EditorField[], title: string, submit: (values: Record<string, string>) => Promise<void>): EditorState {
  return {title, fields, index: 0, submit};
}

export function buildEditor(
  section: SectionId,
  locale: AppLocale,
  view: ViewModel,
  selection: SelectionState,
  item: string | null,
  service: LabsyncService,
  appendLog: Logger,
  refresh: (overrides?: Partial<SelectionState>) => Promise<void>
): EditorState | null {
  const exec: ExecutionContext = {authMode: "auto", logger: () => undefined};
  if (section === "hosts") {
    const host = view.hosts.find((entry) => entry.name === item);
    return createEditor([
      {key: "name", label: "name", type: "text", value: host?.name ?? ""},
      {key: "sshAlias", label: "sshAlias", type: "text", value: host?.sshAlias ?? ""},
      {key: "displayName", label: "displayName", type: "text", value: host?.displayName ?? ""},
      {key: "notes", label: "notes", type: "text", value: host?.notes ?? ""},
      {key: "defaultRemoteRoot", label: "defaultRemoteRoot", type: "text", value: host?.defaultRemoteRoot ?? ""},
      {key: "manualForwardNotes", label: "manualForwardNotes", type: "text", value: host?.manualForwardNotes ?? ""},
      {key: "clearAllForwardings", label: "clearAllForwardings", type: "bool", value: host?.clearAllForwardingsForNonInteractive ? "true" : "false"}
    ], t(locale, host ? "editor.host.edit" : "editor.host.add"), async (values) => {
      const result = await executeAction(service, host ? "hostUpdate" : "hostAdd", host ? {
        name: item,
        patch: {
          sshAlias: values.sshAlias,
          displayName: values.displayName,
          notes: values.notes,
          defaultRemoteRoot: asNullableLenient(values.defaultRemoteRoot),
          manualForwardNotes: values.manualForwardNotes,
          clearAllForwardingsForNonInteractive: asBooleanLenient(values.clearAllForwardings)
        }
      } : {
        name: values.name,
        host: {
          sshAlias: values.sshAlias,
          displayName: values.displayName,
          notes: values.notes,
          defaultRemoteRoot: asNullableLenient(values.defaultRemoteRoot),
          manualForwardNotes: values.manualForwardNotes,
          clearAllForwardingsForNonInteractive: asBooleanLenient(values.clearAllForwardings)
        }
      }, exec);
      appendLog(formatOperationResult(result, {locale, includeLogs: true, showTimestamps: view.ui.showTimestamps}));
      await refresh();
    });
  }

  if (section === "projects") {
    const project = view.projects.find((entry) => entry.name === item);
    return createEditor([
      {key: "name", label: "name", type: "text", value: project?.name ?? ""},
      {key: "path", label: "path", type: "text", value: project?.path ?? ""},
      {key: "defaultTarget", label: "defaultTarget", type: "text", value: project?.defaultTarget ?? ""}
    ], t(locale, project ? "editor.project.edit" : "editor.project.add"), async (values) => {
      const result = await executeAction(service, project ? "projectUpdate" : "projectAdd", project ? {
        name: item,
        path: values.path,
        defaultTarget: asNullableLenient(values.defaultTarget)
      } : {
        name: values.name,
        path: values.path,
        defaultTarget: asNullableLenient(values.defaultTarget)
      }, exec);
      appendLog(formatOperationResult(result, {locale, includeLogs: true, showTimestamps: view.ui.showTimestamps}));
      await refresh({project: project ? selection.project : values.name});
    });
  }

  if (section === "targets") {
    const target = view.targets.find((entry) => entry.name === item);
    return createEditor([
      {key: "project", label: "project", type: "text", value: selection.project ?? view.projects[0]?.name ?? ""},
      {key: "name", label: "name", type: "text", value: target?.name ?? ""},
      {key: "host", label: "host", type: "text", value: target?.host.sshAlias ?? selection.host ?? ""},
      {key: "remotePath", label: "remotePath", type: "text", value: target?.remotePath ?? ""},
      {key: "condaEnv", label: "condaEnv", type: "text", value: target?.condaEnv ?? ""}
    ], t(locale, target ? "editor.target.edit" : "editor.target.add"), async (values) => {
      const result = await executeAction(service, target ? "targetUpdate" : "targetAdd", target ? {
        project: values.project,
        targetName: item,
        patch: {host: values.host, remotePath: values.remotePath, condaEnv: values.condaEnv}
      } : {
        project: values.project,
        targetName: values.name,
        target: {host: values.host, remotePath: values.remotePath, condaEnv: values.condaEnv || values.name}
      }, exec);
      appendLog(formatOperationResult(result, {locale, includeLogs: true, showTimestamps: view.ui.showTimestamps}));
      await refresh({project: values.project, target: (values.name || item) ?? null});
    });
  }

  if (section === "profiles") {
    const profile = view.profiles.find((entry) => entry.name === item);
    return createEditor([
      {key: "name", label: "name", type: "text", value: profile?.name ?? ""},
      {key: "project", label: "project", type: "text", value: profile?.project ?? selection.project ?? ""},
      {key: "action", label: "action", type: "text", value: profile?.action ?? "status"},
      {key: "target", label: "target", type: "text", value: profile?.target ?? selection.target ?? ""},
      {key: "args", label: "args", type: "text", value: profile?.args.join(" ") ?? ""}
    ], t(locale, profile ? "editor.profile.edit" : "editor.profile.add"), async (values) => {
      const result = await executeAction(service, "profileSave", {
        name: profile ? item : values.name,
        profile: {
          project: values.project,
          target: asNullableLenient(values.target),
          action: values.action as Profile["action"],
          args: values.args.split(/\s+/).filter(Boolean)
        }
      }, exec);
      appendLog(formatOperationResult(result, {locale, includeLogs: true, showTimestamps: view.ui.showTimestamps}));
      await refresh();
    });
  }

  if (section === "telegram") {
    return createEditor([
      {key: "enabled", label: "enabled", type: "bool", value: view.telegram.enabled ? "true" : "false"},
      {key: "botTokenEnv", label: "botTokenEnv", type: "text", value: view.telegram.botTokenEnv},
      {key: "allowedUserIds", label: "allowedUserIds", type: "text", value: view.telegram.allowedUserIds.join(",")},
      {key: "allowedChatIds", label: "allowedChatIds", type: "text", value: view.telegram.allowedChatIds.join(",")}
    ], t(locale, "editor.telegram.edit"), async (values) => {
      const result = await executeAction(service, "telegramConfigUpdate", {
        enabled: asBooleanLenient(values.enabled),
        botTokenEnv: values.botTokenEnv,
        allowedUserIds: parseNumberList(values.allowedUserIds),
        allowedChatIds: parseNumberList(values.allowedChatIds)
      }, exec);
      appendLog(formatOperationResult(result, {locale, includeLogs: true, showTimestamps: view.ui.showTimestamps}));
      await refresh();
    });
  }

  if (section === "settings" && item === "appearance") {
    return createEditor([
      {key: "language", label: "language", type: "text", value: view.ui.language},
      {key: "theme", label: "theme", type: "text", value: view.ui.theme},
      {key: "showTimestamps", label: "showTimestamps", type: "bool", value: view.ui.showTimestamps ? "true" : "false"}
    ], t(locale, "editor.section.appearance"), async (values) => {
      const result = await executeAction(service, "uiUpdate", {
        language: values.language,
        theme: values.theme,
        showTimestamps: asBooleanLenient(values.showTimestamps)
      }, exec);
      appendLog(formatOperationResult(result, {locale, includeLogs: true, showTimestamps: true}));
      await refresh();
    });
  }

  if (section === "settings" && item === "startup") {
    return createEditor([
      {key: "defaultProject", label: "defaultProject", type: "text", value: view.startup.defaultProject ?? ""},
      {key: "defaultHost", label: "defaultHost", type: "text", value: view.startup.defaultHost ?? ""},
      {key: "rememberLastProject", label: "rememberLastProject", type: "bool", value: view.startup.rememberLastProject ? "true" : "false"},
      {key: "rememberLastTarget", label: "rememberLastTarget", type: "bool", value: view.startup.rememberLastTarget ? "true" : "false"}
    ], t(locale, "editor.section.startup"), async (values) => {
      const result = await executeAction(service, "startupUpdate", {
        defaultProject: asNullableLenient(values.defaultProject),
        defaultHost: asNullableLenient(values.defaultHost),
        rememberLastProject: asBooleanLenient(values.rememberLastProject),
        rememberLastTarget: asBooleanLenient(values.rememberLastTarget)
      }, exec);
      appendLog(formatOperationResult(result, {locale, includeLogs: true, showTimestamps: view.ui.showTimestamps}));
      await refresh({project: asNullableLenient(values.defaultProject), host: asNullableLenient(values.defaultHost)});
    });
  }

  return null;
}
