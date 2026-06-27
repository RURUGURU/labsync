import React from "react";

import {ACTION_REGISTRY, executeAction, type ActionId} from "./action-registry.js";
import {asBooleanLenient, asNullableLenient, parseNumberList} from "./coerce.js";
import {parseComposerInput, parsePatchArgs} from "./command-parser.js";
import {handleConversationInput} from "./conversation.js";
import {t, type AppLocale} from "./i18n.js";
import {type ExecutionContext, type LabsyncService, type Logger} from "./ops.js";
import {formatOperationResult} from "./results.js";
import {LabsyncError, rememberConversationSelection, saveConversation} from "./storage.js";
import type {AuthMode, ConversationState} from "./schemas.js";
import type {SelectionState, ViewModel} from "./tui.js";

export type ComposerCommandDeps = {
  service: LabsyncService;
  locale: AppLocale;
  selection: SelectionState;
  view: ViewModel;
  conversation: ConversationState | null;
  authMode: AuthMode;
  password: string | null;
  appendLog: Logger;
  refresh: (overrides?: Partial<SelectionState>) => Promise<void>;
  setAuthMode: (mode: AuthMode) => void;
  setPassword: (value: string | null) => void;
  setSelection: React.Dispatch<React.SetStateAction<SelectionState>>;
  setSectionIndex: React.Dispatch<React.SetStateAction<number>>;
  setConversation: React.Dispatch<React.SetStateAction<ConversationState | null>>;
  isBusy: (view: ViewModel, selection: SelectionState) => boolean;
  buildActionPayload: (action: ActionId, selection: SelectionState, parts: string[]) => Record<string, unknown>;
  homeSectionIndex: number;
};

export async function runComposerCommand(rawCommand: string, deps: ComposerCommandDeps): Promise<void> {
  const {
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
    homeSectionIndex
  } = deps;

  const execution: ExecutionContext = {authMode, password: password ?? undefined, logger: () => undefined};

  const runAndLog = async (
    actionId: ActionId,
    args: Record<string, unknown>,
    opts: {showTimestamps?: boolean; refresh?: Partial<SelectionState>} = {}
  ): Promise<void> => {
    const result = await executeAction(service, actionId, args, execution);
    appendLog(formatOperationResult(result, {locale, includeLogs: true, showTimestamps: opts.showTimestamps ?? view.ui.showTimestamps}));
    await refresh(opts.refresh);
  };

  const applyConversationState = async (next: ConversationState | null): Promise<void> => {
    setConversation(next);
    await saveConversation("tui", next);
  };

  const executeFromConversation = async (resolution: ReturnType<typeof handleConversationInput>): Promise<void> => {
    if (resolution.state !== undefined) {
      await applyConversationState(resolution.state);
    }

    if (resolution.kind === "message") {
      if (resolution.selection) {
        setSelection((current) => ({...current, ...resolution.selection}));
        await refresh(resolution.selection);
      }
      appendLog(resolution.message);
      return;
    }

    if (resolution.selection) {
      setSelection((current) => ({...current, ...resolution.selection}));
    }

    if (resolution.message) {
      appendLog(resolution.message);
    }

    const project = typeof resolution.args.project === "string" ? resolution.args.project : selection.project;
    const target = typeof resolution.args.target === "string" ? resolution.args.target : selection.target;
    if (project && target && view.jobs.active.some((job) => job.project === project && job.target === target)) {
      appendLog(t(locale, "composer.busy", {project, target}));
      return;
    }

    const result = await executeAction(service, resolution.actionId, resolution.args, execution);
    appendLog(formatOperationResult(result, {locale, includeLogs: true, showTimestamps: view.ui.showTimestamps}));
    await refresh(resolution.selection);
  };

  const parsed = parseComposerInput(rawCommand);
  if (parsed.mode === "empty") return;

  if (parsed.mode === "hint") {
    const resolvedProject = selection.project ? view.projects.find((entry) => entry.name === selection.project) : null;
    const targetsByProject = Object.fromEntries(
      await Promise.all(
        view.projects.map(async (entry) => [entry.name, (await service.listTargets(entry.name)).map((targetEntry) => targetEntry.name)] as const)
      )
    );
    const knownTargets = selection.project ? (targetsByProject[selection.project] ?? view.targets.map((entry) => entry.name)) : view.targets.map((entry) => entry.name);
    const resolution = handleConversationInput(parsed.text, conversation, {
      scope: "tui",
      locale,
      currentProject: selection.project,
      currentTarget: selection.target,
      defaultProject: view.startup.defaultProject,
      defaultTarget: resolvedProject?.defaultTarget ?? null,
      projects: view.projects.map((entry) => entry.name),
      targets: knownTargets,
      targetsByProject
    });
    await executeFromConversation(resolution);
    return;
  }

  const parts = parsed.parts;
  if (!parts[0]) return;

  if (parts[0] === "help") {
    appendLog([t(locale, "composer.assistantTitle"), "/doctor", "/prepare", "/status", "/project select demo", "/target switch gpu", "/telegram status"].join("\n"));
    return;
  }

  if (parts[0] === "auth") {
    if (!parts[1]) {
      appendLog(t(locale, "composer.authCurrent", {mode: authMode}));
      return;
    }
    setAuthMode(parts[1] as AuthMode);
    appendLog(t(locale, "composer.authSet", {mode: parts[1]}));
    return;
  }

  if (parts[0] === "password") {
    if (!parts[1]) {
      setPassword(null);
      appendLog(t(locale, "composer.clearedPassword"));
      return;
    }
    setPassword(parts.slice(1).join(" "));
    appendLog(t(locale, "composer.savedPassword"));
    return;
  }

  if (parts[0] === "project" && parts[1] === "select") {
    const nextProject = parts[2] ?? null;
    setSelection((current) => ({...current, project: nextProject, target: null}));
    setSectionIndex(homeSectionIndex);
    await applyConversationState({
      scope: "tui",
      pendingIntent: null,
      awaitingField: null,
      slots: {project: null, target: null, action: null, prompt: null, patch: {}},
      lastProject: nextProject,
      lastTarget: null,
      updatedAt: new Date().toISOString()
    });
    await refresh({project: nextProject, target: null});
    appendLog(`${t(locale, "feed.selectionChanged")}\n${t(locale, "label.project")}: ${nextProject ?? t(locale, "empty.none")}`);
    return;
  }

  if (parts[0] === "target" && (parts[1] === "switch" || parts[1] === "select")) {
    const nextTarget = parts[2] ?? null;
    setSelection((current) => ({...current, target: nextTarget}));
    await rememberConversationSelection("tui", {project: selection.project, target: nextTarget});
    appendLog(`${t(locale, "feed.selectionChanged")}\n${t(locale, "label.target")}: ${nextTarget ?? t(locale, "empty.none")}`);
    return;
  }

  if (parts[0] === "jobs") {
    await runAndLog("jobsList", {limit: 10});
    return;
  }

  if (parts[0] === "sessions") {
    await runAndLog("sessionsList", {});
    return;
  }

  if (parts[0] === "defaults") {
    appendLog(formatOperationResult(await executeAction(service, "startupGet", {}, execution), {locale, includeLogs: true, showTimestamps: view.ui.showTimestamps}));
    appendLog(formatOperationResult(await executeAction(service, "uiGet", {}, execution), {locale, includeLogs: true, showTimestamps: view.ui.showTimestamps}));
    await refresh();
    return;
  }

  if (parts[0] === "telegram") {
    const id = parts[1] === "start" ? "telegramDaemonStart" : parts[1] === "stop" ? "telegramDaemonStop" : parts[1] === "config" ? "telegramConfigGet" : "telegramDaemonStatus";
    await runAndLog(id, {});
    return;
  }

  if (parts[0] === "ui") {
    if (parts[1] === "update") {
      const patch = parsePatchArgs(parts.slice(2));
      await runAndLog("uiUpdate", {
        language: patch.language,
        theme: patch.theme,
        showTimestamps: patch.showTimestamps === undefined ? undefined : asBooleanLenient(patch.showTimestamps)
      }, {showTimestamps: true});
      return;
    }
    await runAndLog("uiGet", {}, {showTimestamps: true});
    return;
  }

  if (parts[0] === "host") {
    const sub = parts[1];
    if (sub === "list" || !sub) {
      await runAndLog("hostList", {});
      return;
    }
    if (sub === "add") {
      await runAndLog("hostAdd", {
        name: parts[2],
        host: {sshAlias: parts[3], displayName: parts.slice(4).join(" "), notes: "", defaultRemoteRoot: null, clearAllForwardingsForNonInteractive: false, manualForwardNotes: ""}
      });
      return;
    }
    if (sub === "update") {
      const patch = parsePatchArgs(parts.slice(3));
      await runAndLog("hostUpdate", {
        name: parts[2],
        patch: {
          sshAlias: patch.sshAlias,
          displayName: patch.displayName,
          notes: patch.notes,
          defaultRemoteRoot: patch.defaultRemoteRoot === undefined ? undefined : asNullableLenient(patch.defaultRemoteRoot),
          manualForwardNotes: patch.manualForwardNotes,
          clearAllForwardingsForNonInteractive: patch.clearAllForwardings === undefined ? undefined : asBooleanLenient(patch.clearAllForwardings)
        }
      });
      return;
    }
    if (sub === "remove") {
      await runAndLog("hostRemove", {name: parts[2]});
      return;
    }
  }

  if (parts[0] === "project") {
    const sub = parts[1];
    if (sub === "list" || !sub) {
      await runAndLog("projectList", {});
      return;
    }
    if (sub === "add") {
      await runAndLog("projectAdd", {name: parts[2], path: parts[3], defaultTarget: parts[4] ? asNullableLenient(parts[4]) : null}, {refresh: {project: parts[2] ?? null}});
      return;
    }
    if (sub === "update") {
      const patch = parsePatchArgs(parts.slice(3));
      await runAndLog("projectUpdate", {name: parts[2], path: patch.path, defaultTarget: patch.defaultTarget === undefined ? undefined : asNullableLenient(patch.defaultTarget)});
      return;
    }
    if (sub === "remove") {
      await runAndLog("projectRemove", {name: parts[2]});
      return;
    }
  }

  if (parts[0] === "target") {
    const sub = parts[1];
    if (sub === "list" || !sub) {
      await runAndLog("targetList", {project: parts[2] ?? selection.project});
      return;
    }
    if (sub === "add") {
      await runAndLog("targetAdd", {project: parts[2], targetName: parts[3], target: {host: parts[4], remotePath: parts[5], condaEnv: parts[6] ?? parts[3]}}, {refresh: {project: parts[2] ?? selection.project, target: parts[3] ?? null}});
      return;
    }
    if (sub === "update") {
      const patch = parsePatchArgs(parts.slice(4));
      await runAndLog("targetUpdate", {project: parts[2], targetName: parts[3], patch: {host: patch.host, remotePath: patch.remotePath, condaEnv: patch.condaEnv}}, {refresh: {project: parts[2] ?? selection.project}});
      return;
    }
    if (sub === "remove") {
      await runAndLog("targetRemove", {project: parts[2], targetName: parts[3]}, {refresh: {project: parts[2] ?? selection.project, target: null}});
      return;
    }
  }

  if (parts[0] === "profile") {
    const sub = parts[1];
    if (sub === "list" || !sub) {
      await runAndLog("profileList", {});
      return;
    }
    if (sub === "run") {
      await runAndLog("profileRun", {name: parts[2]});
      return;
    }
    if (sub === "delete") {
      await runAndLog("profileDelete", {name: parts[2]});
      return;
    }
    if (sub === "save") {
      await runAndLog("profileSave", {name: parts[2], profile: {project: parts[3], action: parts[4], target: parts[5] ? asNullableLenient(parts[5]) : null, args: parts.slice(6)}});
      return;
    }
  }

  if (!selection.project) throw new Error(t(locale, "composer.noProject"));
  if (isBusy(view, selection)) {
    appendLog(t(locale, "composer.busy", {project: selection.project ?? "-", target: selection.target ?? "-"}));
    return;
  }

  const action = parts[0] === "codex" ? (parts[1] === "open" ? "codexOpen" : "codexRun") : parts[0];
  if (!(action in ACTION_REGISTRY)) throw new LabsyncError(t(locale, "composer.unknown", {command: action}));
  appendLog(formatOperationResult(await executeAction(service, action as ActionId, buildActionPayload(action as ActionId, selection, parts), execution), {locale, includeLogs: true, showTimestamps: view.ui.showTimestamps}));
  await refresh();
}
