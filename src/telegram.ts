import process from "node:process";

import {Bot, type Context} from "grammy";

import {executeAction, parseAction, type ActionId} from "./action-registry.js";
import {asBooleanStrict, asNullableStrict} from "./coerce.js";
import {parsePatchArgs} from "./command-parser.js";
import {handleConversationInput} from "./conversation.js";
import {resolveLocale, t, telegramHelpText} from "./i18n.js";
import {type ExecutionContext, LabsyncService} from "./ops.js";
import {formatOperationResult} from "./results.js";
import {LabsyncError, loadConfig, loadConversation, rememberConversationSelection, saveConversation} from "./storage.js";
import {startTelegramDaemon, stopTelegramDaemon, telegramStatus} from "./telegram-daemon.js";

type Defaults = {
  project: string | null;
  target: string | null;
};

type TelegramTargetResolver = Pick<LabsyncService, "listProjects" | "listTargets">;

function conversationScope(context: Context): `telegram:${string}` {
  return `telegram:${String(context.chat?.id ?? "unknown")}`;
}

export function isAllowedTelegramRequest(context: Context, allowedUserIds: number[], allowedChatIds: number[]): boolean {
  const userId = context.from?.id ?? null;
  const chatId = context.chat?.id ?? null;
  const userAllowed = userId !== null && allowedUserIds.includes(userId);
  const chatAllowed = chatId !== null && allowedChatIds.includes(chatId);
  return userAllowed || chatAllowed;
}

function splitArgs(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

function toExecution(): ExecutionContext {
  return {
    authMode: "auto",
    nonInteractive: true,
    password: process.env.REMOTE_PASSWORD,
    logger: () => undefined
  };
}

export async function resolveProjectTarget(
  service: TelegramTargetResolver,
  scope: `telegram:${string}`,
  parts: string[],
  defaults: Defaults
): Promise<{
  project: string;
  target: string | undefined;
  rest: string[];
}> {
  const remembered = await resolveTelegramDefaults(scope, defaults);
  const projects = await service.listProjects();
  const projectNames = new Set(projects.map((entry) => entry.name));
  const explicitProject = parts[0] && projectNames.has(parts[0]) ? parts[0] : null;
  const project = explicitProject ?? remembered.project;
  if (!project) {
    throw new LabsyncError("A project name is required.");
  }
  const remaining = explicitProject ? parts.slice(1) : parts;
  const targets = await service.listTargets(project);
  const targetNames = new Set(targets.map((entry) => entry.name));
  const explicitTarget = remaining[0] && targetNames.has(remaining[0]) ? remaining[0] : undefined;
  const target = explicitTarget
    ?? (project === remembered.project ? remembered.target ?? undefined : undefined);
  const rest = explicitTarget ? remaining.slice(1) : remaining;
  return {project, target, rest};
}

function replyText(resultText: string): string {
  return resultText.length <= 4000 ? resultText : `${resultText.slice(0, 3950)}\n...`;
}

async function withReply(context: Context, operation: () => Promise<string>): Promise<void> {
  try {
    const message = await operation();
    console.log(`[telegram] reply chat=${context.chat?.id ?? "?"} text=${JSON.stringify(message.slice(0, 200))}`);
    await context.reply(replyText(message));
  } catch (error) {
    console.error(`[telegram] error chat=${context.chat?.id ?? "?"} message=${error instanceof Error ? error.message : String(error)}`);
    await context.reply(error instanceof Error ? error.message : String(error));
  }
}

async function rememberTelegramContext(scope: `telegram:${string}`, project: string | null, target: string | null): Promise<void> {
  await rememberConversationSelection(scope, {project, target});
}

export async function resolveTelegramDefaults(scope: `telegram:${string}`, defaults: Defaults): Promise<Defaults> {
  const conversation = await loadConversation(scope);
  return {
    project: conversation?.lastProject ?? defaults.project,
    target: conversation?.lastTarget ?? defaults.target
  };
}

const TELEGRAM_COMMANDS = [
  {command: "start", description: "Show welcome message"},
  {command: "help", description: "Show supported labsync commands"},
  {command: "projects", description: "List registered projects"},
  {command: "targets", description: "List targets for a project"},
  {command: "doctor", description: "Run doctor for project/target"},
  {command: "prepare", description: "Sync and prepare remote runtime"},
  {command: "status", description: "Show remote status"},
  {command: "smoke", description: "Run smoke command"},
  {command: "run", description: "Run a named manifest command"},
  {command: "codex_run", description: "Run Codex prompt in tmux"},
  {command: "attach", description: "Prepare tmux remote window"},
  {command: "sessions", description: "List labsync tmux sessions"},
  {command: "jobs", description: "Show recent jobs"},
  {command: "defaults", description: "Show default project and startup config"},
  {command: "set_default_project", description: "Update default project"},
  {command: "host_list", description: "List hosts"},
  {command: "host_add", description: "Add a host"},
  {command: "host_update", description: "Update a host"},
  {command: "host_remove", description: "Remove a host"},
  {command: "project_add", description: "Add a project"},
  {command: "project_update", description: "Update a project"},
  {command: "project_remove", description: "Remove a project"},
  {command: "target_add", description: "Add a target"},
  {command: "target_update", description: "Update a target"},
  {command: "target_remove", description: "Remove a target"},
  {command: "profile_list", description: "List profiles"},
  {command: "profile_save", description: "Save a profile"},
  {command: "profile_delete", description: "Delete a profile"},
  {command: "profile_run", description: "Run a profile"},
  {command: "cancel", description: "Explain current queue policy"}
] as const;

export function renderTelegramHelp(language: unknown, defaultProject: string | null): string {
  return telegramHelpText(resolveLocale(language), defaultProject);
}

async function runAction(service: LabsyncService, id: ActionId, args: unknown, language: unknown, showTimestamps = false): Promise<string> {
  const result = await executeAction(service, id, args, toExecution());
  return formatOperationResult(result, {locale: resolveLocale(language), includeLogs: true, logLimit: 10, showTimestamps});
}

type ConfigType = Awaited<ReturnType<typeof loadConfig>>;

type ActionRequest = {id: ActionId; args: unknown};

type CommandReplyContext = Context & {match: string};

async function buildConversationEnv(
  service: LabsyncService,
  language: unknown,
  defaults: Defaults,
  scope: `telegram:${string}`
) {
  const conversation = await loadConversation(scope);
  const projects = await service.listProjects();
  const currentProject = conversation?.lastProject ?? defaults.project;
  const targetsByProjectEntries = await Promise.all(
    projects.map(async (entry) => [entry.name, (await service.listTargets(entry.name)).map((target) => target.name)] as const)
  );
  const targetsByProject = Object.fromEntries(targetsByProjectEntries);
  const targets = currentProject ? (targetsByProject[currentProject] ?? []) : [];
  const currentTarget = conversation?.lastTarget ?? defaults.target;
  const projectRecord = projects.find((entry) => entry.name === currentProject);
  return {
    conversation,
    env: {
      scope,
      locale: resolveLocale(language),
      currentProject,
      currentTarget,
      defaultProject: defaults.project,
      defaultTarget: projectRecord?.defaultTarget ?? defaults.target ?? null,
      projects: projects.map((entry) => entry.name),
      targets,
      targetsByProject
    }
  };
}

export async function createTelegramBot(service: LabsyncService): Promise<Bot> {
  const config = await loadConfig();
  const token = process.env[config.telegram.botTokenEnv];
  if (!token) {
    throw new LabsyncError(`Telegram bot token is missing in env ${config.telegram.botTokenEnv}`);
  }
  const bot = new Bot(token);
  await bot.api.setMyCommands([...TELEGRAM_COMMANDS]);

  bot.use(async (context, next) => {
    const latest = await loadConfig();
    console.log(`[telegram] update from=${context.from?.id ?? "?"} chat=${context.chat?.id ?? "?"} text=${JSON.stringify(context.msg?.text ?? "")}`);
    if (!isAllowedTelegramRequest(context, latest.telegram.allowedUserIds, latest.telegram.allowedChatIds)) {
      await context.reply(t(resolveLocale(latest.ui.language), "telegram.unauthorized"));
      return;
    }
    await next();
  });
  bot.catch((error) => {
    console.error(`[telegram] bot.catch ${error.error instanceof Error ? error.error.message : String(error.error)}`);
  });

  bot.command("start", async (context) => {
    const latest = await loadConfig();
    const locale = resolveLocale(latest.ui.language);
    await context.reply(`${t(locale, "telegram.ready")}.\n${renderTelegramHelp(latest.ui.language, latest.startup.defaultProject)}`);
  });

  bot.command("help", async (context) => {
    const latest = await loadConfig();
    await context.reply(renderTelegramHelp(latest.ui.language, latest.startup.defaultProject));
  });

  async function replyAction(
    context: CommandReplyContext,
    build: (latest: ConfigType, context: CommandReplyContext) => Promise<ActionRequest> | ActionRequest
  ): Promise<void> {
    await withReply(context, async () => {
      const latest = await loadConfig();
      const {id, args} = await build(latest, context);
      return runAction(service, id, args, latest.ui.language, latest.ui.showTimestamps);
    });
  }

  const READ_ONLY_HANDLERS: ReadonlyArray<{command: string; id: ActionId; args: unknown}> = [
    {command: "projects", id: "projectList", args: {}},
    {command: "sessions", id: "sessionsList", args: {}},
    {command: "jobs", id: "jobsList", args: {limit: 10}},
    {command: "defaults", id: "startupGet", args: {}},
    {command: "host_list", id: "hostList", args: {}},
    {command: "profile_list", id: "profileList", args: {}}
  ];
  for (const {command, id, args} of READ_ONLY_HANDLERS) {
    bot.command(command, async (context) => {
      await replyAction(context, () => ({id, args}));
    });
  }

  const SCOPED_HANDLERS: ReadonlyArray<{command: string; actionId: ActionId}> = [
    {command: "doctor", actionId: "doctor"},
    {command: "prepare", actionId: "prepare"},
    {command: "status", actionId: "status"},
    {command: "attach", actionId: "attach"}
  ];
  for (const {command, actionId} of SCOPED_HANDLERS) {
    bot.command(command, async (context) => {
      await replyAction(context, async (latest, ctx) => {
        const scope = conversationScope(ctx);
        const {project, target} = await resolveProjectTarget(service, scope, splitArgs(ctx.match ?? ""), {
          project: latest.startup.defaultProject,
          target: null
        });
        await rememberTelegramContext(scope, project, target ?? null);
        return {id: actionId, args: {project, target: target ?? null}};
      });
    });
  }

  bot.command("targets", async (context) => {
    await replyAction(context, async (latest, ctx) => {
      const scope = conversationScope(ctx);
      const defaults = await resolveTelegramDefaults(scope, {
        project: latest.startup.defaultProject,
        target: null
      });
      const args = splitArgs(ctx.match ?? "");
      const project = args[0] || defaults.project;
      if (!project) {
        throw new LabsyncError("Usage: /targets <project>");
      }
      await rememberTelegramContext(conversationScope(ctx), project, null);
      return {id: "targetList", args: {project}};
    });
  });

  bot.command("smoke", async (context) => {
    await replyAction(context, async (latest, ctx) => {
      const scope = conversationScope(ctx);
      const {project, target, rest} = await resolveProjectTarget(service, scope, splitArgs(ctx.match ?? ""), {
        project: latest.startup.defaultProject,
        target: null
      });
      await rememberTelegramContext(scope, project, target ?? null);
      return {id: "smoke", args: {project, target: target ?? null, args: rest}};
    });
  });

  bot.command("run", async (context) => {
    await replyAction(context, async (latest, ctx) => {
      const scope = conversationScope(ctx);
      const {project, target, rest} = await resolveProjectTarget(service, scope, splitArgs(ctx.match ?? ""), {
        project: latest.startup.defaultProject,
        target: null
      });
      if (rest.length === 0) {
        throw new LabsyncError("Usage: /run <project> [target] <command> [args...]");
      }
      await rememberTelegramContext(scope, project, target ?? null);
      return {id: "run", args: {
        project,
        target: target ?? null,
        commandName: rest[0],
        args: rest.slice(1)
      }};
    });
  });

  bot.command("codex_run", async (context) => {
    await replyAction(context, async (latest, ctx) => {
      const scope = conversationScope(ctx);
      const {project, target, rest} = await resolveProjectTarget(service, scope, splitArgs(ctx.match ?? ""), {
        project: latest.startup.defaultProject,
        target: null
      });
      if (rest.length === 0) {
        throw new LabsyncError("Usage: /codex_run <project> [target] <prompt...>");
      }
      await rememberTelegramContext(scope, project, target ?? null);
      return {id: "codexRun", args: {
        project,
        target: target ?? null,
        prompt: rest.join(" ")
      }};
    });
  });

  bot.command("set_default_project", async (context) => {
    await replyAction(context, (latest, ctx) => {
      const value = splitArgs(ctx.match ?? "")[0];
      if (!value) {
        throw new LabsyncError("Usage: /set_default_project <project|clear>");
      }
      return {id: "startupUpdate", args: {
        defaultProject: asNullableStrict(value)
      }};
    });
  });

  bot.command("host_add", async (context) => {
    await replyAction(context, (latest, ctx) => {
      const [name, sshAlias, ...displayNameParts] = splitArgs(ctx.match ?? "");
      if (!name || !sshAlias) {
        throw new LabsyncError("Usage: /host_add <name> <sshAlias> [displayName]");
      }
      return {id: "hostAdd", args: {
        name,
        host: {
          sshAlias,
          displayName: displayNameParts.join(" "),
          notes: "",
          defaultRemoteRoot: null,
          clearAllForwardingsForNonInteractive: false,
          manualForwardNotes: ""
        }
      }};
    });
  });

  bot.command("host_update", async (context) => {
    await replyAction(context, (latest, ctx) => {
      const [name, ...patchParts] = splitArgs(ctx.match ?? "");
      if (!name || patchParts.length === 0) {
        throw new LabsyncError("Usage: /host_update <name> key=value ...");
      }
      const patch = parsePatchArgs(patchParts);
      return {id: "hostUpdate", args: {
        name,
        patch: {
          sshAlias: patch.sshAlias,
          displayName: patch.displayName,
          notes: patch.notes,
          defaultRemoteRoot: asNullableStrict(patch.defaultRemoteRoot),
          manualForwardNotes: patch.manualForwardNotes,
          clearAllForwardingsForNonInteractive: asBooleanStrict(patch.clearAllForwardings)
        }
      }};
    });
  });

  bot.command("host_remove", async (context) => {
    await replyAction(context, (latest, ctx) => {
      const name = splitArgs(ctx.match ?? "")[0];
      if (!name) {
        throw new LabsyncError("Usage: /host_remove <name>");
      }
      return {id: "hostRemove", args: {name}};
    });
  });

  bot.command("project_add", async (context) => {
    await replyAction(context, (latest, ctx) => {
      const [name, projectPath, defaultTarget] = splitArgs(ctx.match ?? "");
      if (!name || !projectPath) {
        throw new LabsyncError("Usage: /project_add <name> <path> [defaultTarget]");
      }
      return {id: "projectAdd", args: {
        name,
        path: projectPath,
        defaultTarget: asNullableStrict(defaultTarget) ?? null
      }};
    });
  });

  bot.command("project_update", async (context) => {
    await replyAction(context, (latest, ctx) => {
      const [name, ...patchParts] = splitArgs(ctx.match ?? "");
      if (!name || patchParts.length === 0) {
        throw new LabsyncError("Usage: /project_update <name> key=value ...");
      }
      const patch = parsePatchArgs(patchParts);
      return {id: "projectUpdate", args: {
        name,
        path: patch.path,
        defaultTarget: asNullableStrict(patch.defaultTarget)
      }};
    });
  });

  bot.command("project_remove", async (context) => {
    await replyAction(context, (latest, ctx) => {
      const name = splitArgs(ctx.match ?? "")[0];
      if (!name) {
        throw new LabsyncError("Usage: /project_remove <name>");
      }
      return {id: "projectRemove", args: {name}};
    });
  });

  bot.command("target_add", async (context) => {
    await replyAction(context, (latest, ctx) => {
      const [project, targetName, host, remotePath, condaEnv] = splitArgs(ctx.match ?? "");
      if (!project || !targetName || !host || !remotePath) {
        throw new LabsyncError("Usage: /target_add <project> <target> <host> <remotePath> [condaEnv]");
      }
      return {id: "targetAdd", args: {
        project,
        targetName,
        target: {
          host,
          remotePath,
          condaEnv: condaEnv || targetName
        }
      }};
    });
  });

  bot.command("target_update", async (context) => {
    await replyAction(context, (latest, ctx) => {
      const [project, targetName, ...patchParts] = splitArgs(ctx.match ?? "");
      if (!project || !targetName || patchParts.length === 0) {
        throw new LabsyncError("Usage: /target_update <project> <target> key=value ...");
      }
      const patch = parsePatchArgs(patchParts);
      return {id: "targetUpdate", args: {
        project,
        targetName,
        patch: {
          host: patch.host,
          remotePath: patch.remotePath,
          condaEnv: patch.condaEnv
        }
      }};
    });
  });

  bot.command("target_remove", async (context) => {
    await replyAction(context, (latest, ctx) => {
      const [project, targetName] = splitArgs(ctx.match ?? "");
      if (!project || !targetName) {
        throw new LabsyncError("Usage: /target_remove <project> <target>");
      }
      return {id: "targetRemove", args: {project, targetName}};
    });
  });

  bot.command("profile_save", async (context) => {
    await replyAction(context, (latest, ctx) => {
      const [name, project, action, target, ...args] = splitArgs(ctx.match ?? "");
      if (!name || !project || !action) {
        throw new LabsyncError("Usage: /profile_save <name> <project> <action> [target] [args...]");
      }
      return {id: "profileSave", args: {
        name,
        profile: {
          project,
          target: asNullableStrict(target) ?? null,
          action: parseAction(action),
          args
        }
      }};
    });
  });

  bot.command("profile_delete", async (context) => {
    await replyAction(context, (latest, ctx) => {
      const name = splitArgs(ctx.match ?? "")[0];
      if (!name) {
        throw new LabsyncError("Usage: /profile_delete <name>");
      }
      return {id: "profileDelete", args: {name}};
    });
  });

  bot.command("profile_run", async (context) => {
    await replyAction(context, (latest, ctx) => {
      const name = splitArgs(ctx.match ?? "")[0];
      if (!name) {
        throw new LabsyncError("Usage: /profile_run <name>");
      }
      return {id: "profileRun", args: {name}};
    });
  });

  bot.on("message:text", async (context) => {
    const text = context.message.text.trim();
    if (!text || text.startsWith("/")) {
      return;
    }
    await withReply(context, async () => {
      const latest = await loadConfig();
      const scope = conversationScope(context);
      const {conversation, env} = await buildConversationEnv(service, latest.ui.language, {
        project: latest.startup.defaultProject,
        target: null
      }, scope);
      const resolution = handleConversationInput(text, conversation, env);
      await saveConversation(scope, resolution.state);
      if (resolution.kind === "message") {
        return resolution.message;
      }
      const result = await executeAction(service, resolution.actionId, resolution.args, toExecution());
      const rendered = formatOperationResult(result, {
        locale: resolveLocale(latest.ui.language),
        includeLogs: true,
        logLimit: 10,
        showTimestamps: latest.ui.showTimestamps
      });
      return resolution.message ? `${resolution.message}\n\n${rendered}` : rendered;
    });
  });

  bot.command("cancel", async (context) => {
    const latest = await loadConfig();
    const locale = resolveLocale(latest.ui.language);
    await context.reply(locale === "ko" ? "이 빌드는 겹치는 작업을 큐에 넣지 않고 바로 거부합니다. 현재 실행 중인 작업이 끝난 뒤 다시 시도하세요." : "This build rejects overlapping jobs instead of queueing them. Wait for the active job to finish, then retry.");
  });

  return bot;
}

export async function serveTelegramBot(service: LabsyncService): Promise<void> {
  const bot = await createTelegramBot(service);
  await bot.start();
}

export {startTelegramDaemon, stopTelegramDaemon, telegramStatus};
