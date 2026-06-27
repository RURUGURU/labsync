import {ACTION_REGISTRY, type ActionId} from "./action-registry.js";
import {actionLabel, type AppLocale} from "./i18n.js";
import type {ConversationField, ConversationState} from "./schemas.js";

export type ConversationScope = "tui" | `telegram:${string}`;

export type ConversationEnvironment = {
  scope: ConversationScope;
  locale: AppLocale;
  currentProject: string | null;
  currentTarget: string | null;
  defaultProject: string | null;
  defaultTarget: string | null;
  projects: string[];
  targets: string[];
  targetsByProject?: Record<string, string[]>;
};

type ParsedIntent =
  | {kind: "action"; actionId: ActionId; project: string | null; target: string | null; prompt: string | null}
  | {kind: "query"; actionId: ActionId; project: string | null}
  | {kind: "selection"; field: "project" | "target"; value: string | null}
  | {kind: "ui"; field: "language" | "theme"; value: string | null}
  | {kind: "unknown"};

export type ConversationResolution =
  | {
      kind: "message";
      message: string;
      state: ConversationState | null;
      selection?: Partial<{project: string | null; target: string | null}>;
    }
  | {
      kind: "action";
      actionId: ActionId;
      args: Record<string, unknown>;
      message?: string;
      state: ConversationState | null;
      selection?: Partial<{project: string | null; target: string | null}>;
    };

const YES_WORDS = new Set(["y", "yes", "yeah", "yep", "ok", "okay", "sure", "응", "예", "네", "좋아", "그래", "맞아"]);
const NO_WORDS = new Set(["n", "no", "nope", "아니", "아니오", "아냐", "싫어"]);
const CANCEL_WORDS = new Set(["cancel", "취소", "그만"]);

function localize(locale: AppLocale, ko: string, en: string): string {
  return locale === "ko" ? ko : en;
}

function emptyState(scope: ConversationScope, lastProject: string | null, lastTarget: string | null): ConversationState {
  return {
    scope,
    pendingIntent: null,
    awaitingField: null,
    slots: {
      project: null,
      target: null,
      action: null,
      prompt: null,
      patch: {}
    },
    lastProject,
    lastTarget,
    updatedAt: new Date().toISOString()
  };
}

function withTimestamp(state: ConversationState): ConversationState {
  return {...state, updatedAt: new Date().toISOString()};
}

function lower(value: string): string {
  return value.toLowerCase();
}

function includesAny(text: string, needles: string[]): boolean {
  return needles.some((needle) => text.includes(needle));
}

function normalizeYesNo(text: string): "yes" | "no" | null {
  const token = lower(text.trim());
  if (YES_WORDS.has(token)) return "yes";
  if (NO_WORDS.has(token)) return "no";
  return null;
}

function findKnownValue(text: string, candidates: string[]): string | null {
  const lowered = lower(text);
  const exact = candidates.find((candidate) => lower(candidate) === lowered);
  if (exact) {
    return exact;
  }
  return candidates.find((candidate) => lowered.includes(lower(candidate))) ?? null;
}

function allTargets(env: ConversationEnvironment): string[] {
  const flattened = Object.values(env.targetsByProject ?? {}).flat();
  if (flattened.length === 0) {
    return env.targets;
  }
  return [...new Set(flattened)];
}

function actionNeedsTarget(actionId: ActionId): boolean {
  return ["doctor", "prepare", "status", "smoke", "attach", "session", "shell", "codexOpen", "codexRun"].includes(actionId);
}

function candidateProject(env: ConversationEnvironment, state: ConversationState): string | null {
  return env.currentProject ?? state.lastProject ?? env.defaultProject ?? null;
}

function candidateTarget(env: ConversationEnvironment, state: ConversationState, project: string | null): string | null {
  const targets = projectTargets(env, project);
  if (project && env.currentProject && project !== env.currentProject) {
    const remembered = state.lastProject === project && state.lastTarget && targets.includes(state.lastTarget)
      ? state.lastTarget
      : null;
    return remembered ?? targets[0] ?? null;
  }
  const current = env.currentTarget && targets.includes(env.currentTarget) ? env.currentTarget : null;
  const remembered = state.lastTarget && targets.includes(state.lastTarget) ? state.lastTarget : null;
  const fallback = env.defaultTarget && targets.includes(env.defaultTarget) ? env.defaultTarget : null;
  return current ?? remembered ?? fallback ?? targets[0] ?? null;
}

function projectTargets(env: ConversationEnvironment, project: string | null): string[] {
  if (!project) {
    return allTargets(env);
  }
  return env.targetsByProject?.[project] ?? env.targets;
}

function askForField(locale: AppLocale, field: ConversationField, candidate: string | null): string {
  if (field === "project") {
    return candidate
      ? localize(locale, `프로젝트가 비어 있습니다. ${candidate}로 실행할까요?`, `Project is missing. Use ${candidate}?`)
      : localize(locale, "어느 project로 실행할까요?", "Which project should I use?");
  }
  if (field === "target") {
    return candidate
      ? localize(locale, `현재 target은 ${candidate}입니다. 그대로 사용할까요?`, `The current target is ${candidate}. Use it?`)
      : localize(locale, "어느 target으로 실행할까요?", "Which target should I use?");
  }
  if (field === "prompt") {
    return localize(locale, "Codex에 보낼 prompt를 입력해 주세요.", "Enter the prompt for Codex.");
  }
  if (field === "language") {
    return localize(locale, "언어를 입력해 주세요. ko, en, auto 중 하나를 쓸 수 있습니다.", "Choose a language: ko, en, or auto.");
  }
  return localize(locale, "테마를 입력해 주세요. dark, light, system 중 하나를 쓸 수 있습니다.", "Choose a theme: dark, light, or system.");
}

function unknownMessage(locale: AppLocale): string {
  return localize(
    locale,
    "이 입력은 아직 바로 실행할 수 없습니다. 예: 상태 확인해줘, prepare 돌려줘, 텔레그램 켜줘, 프로젝트 목록 보여줘",
    "I could not map that input yet. Try: check status, run prepare, start telegram, list projects."
  );
}

function parseIntent(text: string, env: ConversationEnvironment): ParsedIntent {
  const trimmed = text.trim();
  const lowered = lower(trimmed);
  const project = findKnownValue(trimmed, env.projects);
  const target = findKnownValue(trimmed, allTargets(env));

  if (includesAny(lowered, ["프로젝트 목록", "project list", "projects"])) {
    return {kind: "query", actionId: "projectList", project: null};
  }
  if (includesAny(lowered, ["타깃 목록", "target list", "targets"])) {
    return {kind: "query", actionId: "targetList", project};
  }
  if (includesAny(lowered, ["호스트 목록", "host list", "hosts"])) {
    return {kind: "query", actionId: "hostList", project: null};
  }
  if (includesAny(lowered, ["프로필 목록", "profile list", "profiles"])) {
    return {kind: "query", actionId: "profileList", project: null};
  }
  if (includesAny(lowered, ["최근 실행", "작업 목록", "jobs", "job history"])) {
    return {kind: "query", actionId: "jobsList", project: null};
  }
  if (includesAny(lowered, ["세션 목록", "session list", "sessions"])) {
    return {kind: "query", actionId: "sessionsList", project: null};
  }
  if (includesAny(lowered, ["기본값", "defaults", "startup"])) {
    return {kind: "query", actionId: "startupGet", project: null};
  }
  if (includesAny(lowered, ["텔레그램 켜", "telegram start", "start telegram"])) {
    return {kind: "query", actionId: "telegramDaemonStart", project: null};
  }
  if (includesAny(lowered, ["텔레그램 꺼", "telegram stop", "stop telegram"])) {
    return {kind: "query", actionId: "telegramDaemonStop", project: null};
  }
  if (includesAny(lowered, ["텔레그램 상태", "telegram status"])) {
    return {kind: "query", actionId: "telegramDaemonStatus", project: null};
  }
  if (includesAny(lowered, ["언어", "language"]) && includesAny(lowered, ["바꿔", "change", "switch", "set"])) {
    const value = includesAny(lowered, ["한국어", "ko"]) ? "ko" : includesAny(lowered, ["영어", "english", "en"]) ? "en" : includesAny(lowered, ["auto", "자동"]) ? "auto" : null;
    return {kind: "ui", field: "language", value};
  }
  if (includesAny(lowered, ["테마", "theme"]) && includesAny(lowered, ["바꿔", "change", "switch", "set"])) {
    const value = includesAny(lowered, ["light"]) ? "light" : includesAny(lowered, ["system"]) ? "system" : includesAny(lowered, ["dark", "어둡"]) ? "dark" : null;
    return {kind: "ui", field: "theme", value};
  }
  if (includesAny(lowered, ["프로젝트", "project"]) && includesAny(lowered, ["선택", "바꿔", "switch", "select"])) {
    return {kind: "selection", field: "project", value: project};
  }
  if (includesAny(lowered, ["타깃", "target"]) && includesAny(lowered, ["선택", "바꿔", "switch", "select"])) {
    return {kind: "selection", field: "target", value: target};
  }
  if (includesAny(lowered, ["codex"]) && includesAny(lowered, ["열", "open"])) {
    return {kind: "action", actionId: "codexOpen", project, target, prompt: null};
  }
  if (includesAny(lowered, ["codex"]) && includesAny(lowered, ["실행", "run"])) {
    const prompt = trimmed.replace(/.*codex/i, "").replace(/(실행|run)/i, "").trim();
    return {kind: "action", actionId: "codexRun", project, target, prompt: prompt || null};
  }
  if (includesAny(lowered, ["쉘", "shell"])) {
    return {kind: "action", actionId: "shell", project, target, prompt: null};
  }
  if (includesAny(lowered, ["세션 연결", "attach", "연결해"])) {
    return {kind: "action", actionId: "attach", project, target, prompt: null};
  }
  if (includesAny(lowered, ["스모크", "smoke"])) {
    return {kind: "action", actionId: "smoke", project, target, prompt: null};
  }
  if (includesAny(lowered, ["상태", "status"])) {
    return {kind: "action", actionId: "status", project, target, prompt: null};
  }
  if (includesAny(lowered, ["준비", "prepare"])) {
    return {kind: "action", actionId: "prepare", project, target, prompt: null};
  }
  if (includesAny(lowered, ["점검", "doctor", "진단"])) {
    return {kind: "action", actionId: "doctor", project, target, prompt: null};
  }
  return {kind: "unknown"};
}

function normalizeConversationState(
  conversation: ConversationState | null,
  env: ConversationEnvironment
): ConversationState {
  return conversation
    ? withTimestamp({...conversation, scope: env.scope})
    : emptyState(env.scope, env.currentProject ?? env.defaultProject ?? null, env.currentTarget ?? env.defaultTarget ?? null);
}

function buildSelectionMessage(locale: AppLocale, field: "project" | "target", value: string): string {
  if (field === "project") {
    return localize(locale, `현재 project를 ${value}로 바꿨습니다.`, `Switched the current project to ${value}.`);
  }
  return localize(locale, `현재 target을 ${value}로 바꿨습니다.`, `Switched the current target to ${value}.`);
}

function validateFieldValue(field: ConversationField, text: string, env: ConversationEnvironment, project: string | null): string | null {
  if (field === "project") {
    return findKnownValue(text, env.projects);
  }
  if (field === "target") {
    return findKnownValue(text, projectTargets(env, project));
  }
  if (field === "prompt") {
    return text.trim() || null;
  }
  if (field === "language") {
    const lowered = lower(text);
    if (["ko", "한국어"].includes(lowered)) return "ko";
    if (["en", "english", "영어"].includes(lowered)) return "en";
    if (["auto", "자동"].includes(lowered)) return "auto";
    return null;
  }
  const lowered = lower(text);
  if (["dark", "light", "system"].includes(lowered)) return lowered;
  return null;
}

function resolvePendingAction(
  state: ConversationState,
  env: ConversationEnvironment
): ConversationResolution {
  const next = withTimestamp(state);
  if (!next.pendingIntent || !(next.pendingIntent in ACTION_REGISTRY)) {
    return {kind: "message", message: unknownMessage(env.locale), state: next};
  }
  const actionId = next.pendingIntent as ActionId;
  if (next.slots.project && next.slots.target && !projectTargets(env, next.slots.project).includes(next.slots.target)) {
    next.slots.target = null;
  }

  if (!next.slots.project) {
    const candidate = candidateProject(env, next);
    next.awaitingField = "project";
    next.slots.project = candidate;
    return {kind: "message", message: askForField(env.locale, "project", candidate), state: next};
  }

  if (actionNeedsTarget(actionId) && !next.slots.target) {
    const candidate = candidateTarget(env, next, next.slots.project);
    next.awaitingField = "target";
    next.slots.target = candidate;
    return {kind: "message", message: askForField(env.locale, "target", candidate), state: next};
  }

  if (actionId === "codexRun" && !next.slots.prompt) {
    next.awaitingField = "prompt";
    return {kind: "message", message: askForField(env.locale, "prompt", null), state: next};
  }

  next.awaitingField = null;
  return {
    kind: "action",
    actionId,
    args: {
      project: next.slots.project,
      target: next.slots.target,
      ...(actionId === "codexRun" ? {prompt: next.slots.prompt} : {})
    },
    message: localize(
      env.locale,
      `${actionLabel(env.locale, actionId)} ${next.slots.project}/${next.slots.target ?? "-"} 실행을 준비합니다.`,
      `Preparing ${actionLabel(env.locale, actionId)} for ${next.slots.project}/${next.slots.target ?? "-"}.`
    ),
    state: {
      ...emptyState(env.scope, next.slots.project, next.slots.target),
      lastProject: next.slots.project,
      lastTarget: next.slots.target
    },
    selection: {project: next.slots.project, target: next.slots.target}
  };
}

function continuePending(
  text: string,
  conversation: ConversationState,
  env: ConversationEnvironment
): ConversationResolution {
  const answer = normalizeYesNo(text);
  const next = withTimestamp(conversation);

  if (!next.pendingIntent) {
    return {kind: "message", message: unknownMessage(env.locale), state: next};
  }

  if (CANCEL_WORDS.has(lower(text.trim()))) {
    return {
      kind: "message",
      message: localize(env.locale, "현재 대화를 취소했습니다.", "Cancelled the pending request."),
      state: emptyState(env.scope, next.lastProject, next.lastTarget)
    };
  }

  if (next.awaitingField && answer) {
    const awaitingValue = next.awaitingField === "project" || next.awaitingField === "target" || next.awaitingField === "prompt"
      ? next.slots[next.awaitingField]
      : next.slots.patch[next.awaitingField] ?? null;
    if (answer === "yes" && awaitingValue) {
      next.awaitingField = null;
      if (next.pendingIntent === "uiUpdate") {
        const patch = next.slots.patch;
        return {
          kind: "action",
          actionId: "uiUpdate",
          args: patch,
          state: emptyState(env.scope, next.lastProject, next.lastTarget)
        };
      }
      if (next.pendingIntent === "targetList") {
        return {
          kind: "action",
          actionId: "targetList",
          args: {project: next.slots.project},
          state: {
            ...emptyState(env.scope, next.slots.project, next.lastTarget),
            lastProject: next.slots.project,
            lastTarget: next.lastTarget
          },
          selection: {project: next.slots.project}
        };
      }
      if (next.pendingIntent === "projectSelect" && next.slots.project) {
        return {
          kind: "message",
          message: buildSelectionMessage(env.locale, "project", next.slots.project),
          state: {
            ...emptyState(env.scope, next.slots.project, null),
            lastProject: next.slots.project,
            lastTarget: null
          },
          selection: {project: next.slots.project, target: null}
        };
      }
      if (next.pendingIntent === "targetSelect" && next.slots.target) {
        return {
          kind: "message",
          message: buildSelectionMessage(env.locale, "target", next.slots.target),
          state: {
            ...emptyState(env.scope, next.lastProject, next.slots.target),
            lastProject: next.lastProject,
            lastTarget: next.slots.target
          },
          selection: {target: next.slots.target}
        };
      }
      return resolvePendingAction(next, env);
    }
    if (next.awaitingField === "project" || next.awaitingField === "target" || next.awaitingField === "prompt") {
      next.slots = {
        ...next.slots,
        [next.awaitingField]: null
      };
    } else {
      next.slots = {
        ...next.slots,
        patch: {
          ...next.slots.patch,
          [next.awaitingField]: ""
        }
      };
    }
    return {
      kind: "message",
      message: askForField(env.locale, next.awaitingField, null),
      state: next
    };
  }

  if (next.awaitingField) {
    const value = validateFieldValue(next.awaitingField, text, env, next.slots.project);
    if (!value) {
      return {
        kind: "message",
        message: askForField(env.locale, next.awaitingField, null),
        state: next
      };
    }
    if (next.pendingIntent === "uiUpdate") {
      next.slots.patch = {
        ...next.slots.patch,
        [next.awaitingField]: value
      };
      return {
        kind: "action",
        actionId: "uiUpdate",
        args: next.slots.patch,
        state: emptyState(env.scope, next.lastProject, next.lastTarget)
      };
    }
    if (next.awaitingField === "project") {
      const validTargets = projectTargets(env, value);
      next.slots = {
        ...next.slots,
        project: value,
        target: next.slots.target && validTargets.includes(next.slots.target) ? next.slots.target : null
      };
    } else {
      next.slots = {...next.slots, [next.awaitingField]: value};
    }
    next.awaitingField = null;
    if (next.pendingIntent === "targetList") {
      return {
        kind: "action",
        actionId: "targetList",
        args: {project: value},
        state: {
          ...emptyState(env.scope, value, null),
          lastProject: value,
          lastTarget: null
        },
        selection: {project: value}
      };
    }
    if (next.pendingIntent === "projectSelect") {
      return {
        kind: "message",
        message: buildSelectionMessage(env.locale, "project", value),
        state: {
          ...emptyState(env.scope, value, null),
          lastProject: value,
          lastTarget: null
        },
        selection: {project: value, target: null}
      };
    }
    if (next.pendingIntent === "targetSelect") {
      return {
        kind: "message",
        message: buildSelectionMessage(env.locale, "target", value),
        state: {
          ...emptyState(env.scope, next.lastProject, value),
          lastProject: next.lastProject,
          lastTarget: value
        },
        selection: {target: value}
      };
    }
    return resolvePendingAction(next, env);
  }

  return {kind: "message", message: unknownMessage(env.locale), state: next};
}

export function handleConversationInput(
  input: string,
  conversation: ConversationState | null,
  env: ConversationEnvironment
): ConversationResolution {
  const text = input.trim();
  const state = normalizeConversationState(conversation, env);
  if (!text) {
    return {kind: "message", message: unknownMessage(env.locale), state};
  }
  if (state.pendingIntent) {
    return continuePending(text, state, env);
  }

  const parsed = parseIntent(text, env);
  if (parsed.kind === "unknown") {
    return {kind: "message", message: unknownMessage(env.locale), state};
  }

  if (parsed.kind === "query") {
    if (parsed.actionId === "targetList" && parsed.project) {
      return {
        kind: "action",
        actionId: "targetList",
        args: {project: parsed.project},
        state: {
          ...emptyState(env.scope, parsed.project, null),
          lastProject: parsed.project,
          lastTarget: null
        },
        selection: {project: parsed.project, target: null}
      };
    }
    if (parsed.actionId === "targetList" && !parsed.project) {
      const candidate = candidateProject(env, state);
      if (!candidate) {
        return {
          kind: "message",
          message: askForField(env.locale, "project", null),
          state: {
            ...state,
            pendingIntent: "targetList",
            awaitingField: "project",
            slots: {...state.slots, project: null}
          }
        };
      }
      return {
        kind: "action",
        actionId: "targetList",
        args: {project: candidate},
        state: {
          ...emptyState(env.scope, candidate, state.lastTarget),
          lastProject: candidate,
          lastTarget: state.lastTarget
        },
        selection: {project: candidate}
      };
    }
    return {kind: "action", actionId: parsed.actionId, args: {}, state};
  }

  if (parsed.kind === "selection") {
    if (parsed.field === "target" && parsed.value) {
      const activeProject = candidateProject(env, state);
      if (activeProject && !projectTargets(env, activeProject).includes(parsed.value)) {
        const candidate = candidateTarget(env, state, activeProject);
        return {
          kind: "message",
          message: askForField(env.locale, "target", candidate),
          state: {
            ...state,
            pendingIntent: "targetSelect",
            awaitingField: "target",
            slots: {
              ...state.slots,
              target: candidate
            }
          }
        };
      }
    }
    if (parsed.value) {
      return {
        kind: "message",
        message: buildSelectionMessage(env.locale, parsed.field, parsed.value),
        state: {
          ...emptyState(
            env.scope,
            parsed.field === "project" ? parsed.value : state.lastProject,
            parsed.field === "target" ? parsed.value : null
          ),
          lastProject: parsed.field === "project" ? parsed.value : state.lastProject,
          lastTarget: parsed.field === "target" ? parsed.value : null
        },
        selection: parsed.field === "project"
          ? {project: parsed.value, target: null}
          : {target: parsed.value}
      };
    }
    return {
      kind: "message",
      message: askForField(env.locale, parsed.field, parsed.field === "project" ? candidateProject(env, state) : candidateTarget(env, state, candidateProject(env, state))),
      state: {
        ...state,
        pendingIntent: parsed.field === "project" ? "projectSelect" : "targetSelect",
        awaitingField: parsed.field,
        slots: {
          ...state.slots,
          [parsed.field]: parsed.field === "project" ? candidateProject(env, state) : candidateTarget(env, state, candidateProject(env, state))
        }
      }
    };
  }

  if (parsed.kind === "ui") {
    if (parsed.value) {
      return {
        kind: "action",
        actionId: "uiUpdate",
        args: {[parsed.field]: parsed.value},
        state: emptyState(env.scope, state.lastProject, state.lastTarget)
      };
    }
    return {
      kind: "message",
      message: askForField(env.locale, parsed.field, null),
      state: {
        ...state,
        pendingIntent: "uiUpdate",
        awaitingField: parsed.field,
        slots: {...state.slots, patch: {}}
      }
    };
  }

  const nextState: ConversationState = {
    ...state,
    pendingIntent: parsed.actionId,
    awaitingField: null,
    slots: {
      ...state.slots,
      action: parsed.actionId,
      project: parsed.project,
      target: parsed.target,
      prompt: parsed.prompt,
      patch: {}
    }
  };
  return resolvePendingAction(nextState, env);
}
