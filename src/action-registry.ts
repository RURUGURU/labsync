import {z} from "zod";

import {type ExecutionContext, LabsyncService, type TargetSummary} from "./ops.js";
import {createOperationResult, type OperationResult} from "./results.js";
import {
  actionSchema,
  hostSchema,
  profileSchema,
  targetSchema,
  uiSettingsSchema,
  type ChannelName
} from "./schemas.js";
import {startTelegramDaemon, stopTelegramDaemon, telegramStatus} from "./telegram-daemon.js";

export type ActionSpec = {
  id: string;
  description: string;
  channels: ChannelName[];
  interactiveAllowed: boolean;
  authRequired: boolean;
  argsSchema: z.ZodTypeAny;
  execute: (service: LabsyncService, args: any, execution: ExecutionContext) => Promise<OperationResult>;
};

function result(actionId: string, title: string, patch: Partial<OperationResult> = {}): OperationResult {
  return createOperationResult(actionId, title, patch);
}

function summarizeTarget(target: TargetSummary): string {
  return `host=${target.host.sshAlias} remote=${target.remotePath} conda=${target.condaEnv}`;
}

const noopExecution: ExecutionContext = {
  authMode: "auto"
};

export const ACTION_REGISTRY = {
  doctor: {
    id: "doctor",
    description: "Run doctor checks for a project target.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: true,
    argsSchema: z.object({
      project: z.string().min(1),
      target: z.string().nullable().optional()
    }),
    execute: (service, args, execution) => service.doctor(args.project, args.target ?? undefined, execution)
  },
  prepare: {
    id: "prepare",
    description: "Sync files and prepare the remote environment.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: true,
    argsSchema: z.object({
      project: z.string().min(1),
      target: z.string().nullable().optional()
    }),
    execute: (service, args, execution) => service.prepare(args.project, args.target ?? undefined, execution)
  },
  status: {
    id: "status",
    description: "Inspect target status and recent artifacts.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: true,
    argsSchema: z.object({
      project: z.string().min(1),
      target: z.string().nullable().optional()
    }),
    execute: (service, args, execution) => service.status(args.project, args.target ?? undefined, execution)
  },
  smoke: {
    id: "smoke",
    description: "Run the manifest smoke command.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: true,
    argsSchema: z.object({
      project: z.string().min(1),
      target: z.string().nullable().optional(),
      args: z.array(z.string()).default([])
    }),
    execute: (service, args, execution) => service.smoke(args.project, args.target ?? undefined, args.args, execution)
  },
  run: {
    id: "run",
    description: "Run a named manifest command.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: true,
    argsSchema: z.object({
      project: z.string().min(1),
      target: z.string().nullable().optional(),
      commandName: z.string().min(1),
      args: z.array(z.string()).default([])
    }),
    execute: (service, args, execution) => service.runNamed(args.project, args.target ?? undefined, args.commandName, args.args, execution)
  },
  shell: {
    id: "shell",
    description: "Open an interactive remote shell.",
    channels: ["cli", "tui"],
    interactiveAllowed: true,
    authRequired: true,
    argsSchema: z.object({
      project: z.string().min(1),
      target: z.string().nullable().optional()
    }),
    execute: (service, args, execution) => service.shell(args.project, args.target ?? undefined, execution)
  },
  attach: {
    id: "attach",
    description: "Prepare and attach the tmux remote window.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: true,
    authRequired: true,
    argsSchema: z.object({
      project: z.string().min(1),
      target: z.string().nullable().optional()
    }),
    execute: (service, args, execution) => service.attach(args.project, args.target ?? undefined, execution)
  },
  session: {
    id: "session",
    description: "Alias for attach.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: true,
    authRequired: true,
    argsSchema: z.object({
      project: z.string().min(1),
      target: z.string().nullable().optional()
    }),
    execute: (service, args, execution) => service.session(args.project, args.target ?? undefined, execution)
  },
  codexOpen: {
    id: "codexOpen",
    description: "Open a Codex window in tmux.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: true,
    authRequired: true,
    argsSchema: z.object({
      project: z.string().min(1),
      target: z.string().nullable().optional()
    }),
    execute: (service, args, execution) => service.codexOpen(args.project, args.target ?? undefined, execution)
  },
  codexRun: {
    id: "codexRun",
    description: "Run Codex in the codex-run tmux window.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: true,
    argsSchema: z.object({
      project: z.string().min(1),
      target: z.string().nullable().optional(),
      prompt: z.string().min(1)
    }),
    execute: (service, args, execution) => service.codexRun(args.project, args.target ?? undefined, args.prompt, execution)
  },
  hostList: {
    id: "hostList",
    description: "List registered hosts.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({}),
    execute: async (service) => {
      const hosts = await service.listHosts();
      return result("hostList", "hosts listed", {
        summary: {count: String(hosts.length)},
        logs: hosts.map((host) => `${host.name}: ${host.sshAlias}${host.displayName ? ` (${host.displayName})` : ""}`)
      });
    }
  },
  hostGet: {
    id: "hostGet",
    description: "Show one host.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({name: z.string().min(1)}),
    execute: async (service, args) => {
      const host = await service.getHost(args.name);
      return result("hostGet", `host ${args.name}`, {
        summary: {
          sshAlias: host.sshAlias,
          displayName: host.displayName || "-",
          defaultRemoteRoot: host.defaultRemoteRoot ?? "-",
          clearAllForwardings: host.clearAllForwardingsForNonInteractive ? "yes" : "no"
        },
        logs: host.notes ? [host.notes] : []
      });
    }
  },
  hostAdd: {
    id: "hostAdd",
    description: "Add a host.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({
      name: z.string().min(1),
      host: hostSchema
    }),
    execute: async (service, args) => {
      await service.addHost(args.name, args.host);
      return result("hostAdd", `host ${args.name} added`, {
        summary: {sshAlias: args.host.sshAlias, displayName: args.host.displayName || "-"}
      });
    }
  },
  hostUpdate: {
    id: "hostUpdate",
    description: "Update a host.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({
      name: z.string().min(1),
      patch: hostSchema.partial()
    }),
    execute: async (service, args) => {
      const host = await service.updateHost(args.name, args.patch);
      return result("hostUpdate", `host ${args.name} updated`, {
        summary: {sshAlias: host.sshAlias, displayName: host.displayName || "-"}
      });
    }
  },
  hostRemove: {
    id: "hostRemove",
    description: "Remove a host.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({name: z.string().min(1)}),
    execute: async (service, args) => {
      await service.removeHost(args.name);
      return result("hostRemove", `host ${args.name} removed`);
    }
  },
  projectList: {
    id: "projectList",
    description: "List projects.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({}),
    execute: async (service) => {
      const projects = await service.listProjects();
      return result("projectList", "projects listed", {
        summary: {count: String(projects.length)},
        logs: projects.map((project) => `${project.name}: ${project.path} default=${project.defaultTarget ?? "-"}`)
      });
    }
  },
  projectGet: {
    id: "projectGet",
    description: "Show one project.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({name: z.string().min(1)}),
    execute: async (service, args) => {
      const project = await service.getProject(args.name);
      return result("projectGet", `project ${args.name}`, {
        summary: {
          path: project.path,
          defaultTarget: project.defaultTarget ?? "-",
          manifestExists: project.manifestExists ? "yes" : "no"
        }
      });
    }
  },
  projectAdd: {
    id: "projectAdd",
    description: "Add a project.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({
      name: z.string().min(1),
      path: z.string().min(1),
      defaultTarget: z.string().nullable().default(null)
    }),
    execute: async (service, args) => {
      await service.addProject(args.name, args.path, args.defaultTarget);
      return result("projectAdd", `project ${args.name} added`, {
        summary: {path: args.path, defaultTarget: args.defaultTarget ?? "-"}
      });
    }
  },
  projectUpdate: {
    id: "projectUpdate",
    description: "Update a project.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({
      name: z.string().min(1),
      path: z.string().optional(),
      defaultTarget: z.string().nullable().optional()
    }),
    execute: async (service, args) => {
      const project = await service.updateProject(args.name, {
        path: args.path,
        defaultTarget: args.defaultTarget
      });
      return result("projectUpdate", `project ${args.name} updated`, {
        summary: {
          path: project.path,
          defaultTarget: project.defaultTarget ?? "-"
        }
      });
    }
  },
  projectRemove: {
    id: "projectRemove",
    description: "Remove a project.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({name: z.string().min(1)}),
    execute: async (service, args) => {
      await service.removeProject(args.name);
      return result("projectRemove", `project ${args.name} removed`);
    }
  },
  targetList: {
    id: "targetList",
    description: "List targets for a project.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({project: z.string().min(1)}),
    execute: async (service, args) => {
      const targets = await service.listTargets(args.project);
      return result("targetList", `targets for ${args.project}`, {
        summary: {count: String(targets.length)},
        logs: targets.map((target) => `${target.name}: ${summarizeTarget(target)}`)
      });
    }
  },
  targetGet: {
    id: "targetGet",
    description: "Show one target.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({
      project: z.string().min(1),
      target: z.string().min(1)
    }),
    execute: async (service, args) => {
      const target = await service.getTarget(args.project, args.target);
      return result("targetGet", `target ${args.project}/${args.target}`, {
        summary: {
          host: target.host.sshAlias,
          remotePath: target.remotePath,
          condaEnv: target.condaEnv
        }
      });
    }
  },
  targetAdd: {
    id: "targetAdd",
    description: "Add a target to a project.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({
      project: z.string().min(1),
      targetName: z.string().min(1),
      target: targetSchema
    }),
    execute: async (service, args) => {
      await service.addTarget(args.project, args.targetName, args.target);
      return result("targetAdd", `target ${args.project}/${args.targetName} added`, {
        summary: {
          host: args.target.host,
          remotePath: args.target.remotePath,
          condaEnv: args.target.condaEnv
        }
      });
    }
  },
  targetUpdate: {
    id: "targetUpdate",
    description: "Update a target.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({
      project: z.string().min(1),
      targetName: z.string().min(1),
      patch: targetSchema.partial()
    }),
    execute: async (service, args) => {
      const target = await service.updateTarget(args.project, args.targetName, args.patch);
      return result("targetUpdate", `target ${args.project}/${args.targetName} updated`, {
        summary: {
          host: target.host.sshAlias,
          remotePath: target.remotePath,
          condaEnv: target.condaEnv
        }
      });
    }
  },
  targetRemove: {
    id: "targetRemove",
    description: "Remove a target.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({
      project: z.string().min(1),
      targetName: z.string().min(1)
    }),
    execute: async (service, args) => {
      await service.removeTarget(args.project, args.targetName);
      return result("targetRemove", `target ${args.project}/${args.targetName} removed`);
    }
  },
  profileList: {
    id: "profileList",
    description: "List profiles.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({}),
    execute: async (service) => {
      const profiles = await service.listProfiles();
      return result("profileList", "profiles listed", {
        summary: {count: String(profiles.length)},
        logs: profiles.map((profile) => `${profile.name}: ${profile.action} ${profile.project}/${profile.target ?? "-"}`)
      });
    }
  },
  profileGet: {
    id: "profileGet",
    description: "Show one profile.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({name: z.string().min(1)}),
    execute: async (service, args) => {
      const profile = await service.getProfile(args.name);
      return result("profileGet", `profile ${args.name}`, {
        summary: {
          project: profile.project,
          target: profile.target ?? "-",
          action: profile.action,
          args: profile.args.join(" ") || "-"
        }
      });
    }
  },
  profileSave: {
    id: "profileSave",
    description: "Save a profile.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({
      name: z.string().min(1),
      profile: profileSchema
    }),
    execute: async (service, args) => {
      await service.saveProfile(args.name, args.profile);
      return result("profileSave", `profile ${args.name} saved`, {
        summary: {
          project: args.profile.project,
          target: args.profile.target ?? "-",
          action: args.profile.action
        }
      });
    }
  },
  profileDelete: {
    id: "profileDelete",
    description: "Delete a profile.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({name: z.string().min(1)}),
    execute: async (service, args) => {
      await service.deleteProfile(args.name);
      return result("profileDelete", `profile ${args.name} removed`);
    }
  },
  profileRun: {
    id: "profileRun",
    description: "Run a saved profile.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: true,
    argsSchema: z.object({name: z.string().min(1)}),
    execute: (service, args, execution) => service.runProfile(args.name, execution)
  },
  startupGet: {
    id: "startupGet",
    description: "Show startup defaults.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({}),
    execute: async (service) => {
      const startup = await service.getStartupSettings();
      return result("startupGet", "startup settings", {
        summary: {
          defaultProject: startup.defaultProject ?? "-",
          defaultHost: startup.defaultHost ?? "-",
          rememberLastProject: startup.rememberLastProject ? "yes" : "no",
          rememberLastTarget: startup.rememberLastTarget ? "yes" : "no"
        }
      });
    }
  },
  startupUpdate: {
    id: "startupUpdate",
    description: "Update startup defaults.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({
      defaultProject: z.string().nullable().optional(),
      defaultHost: z.string().nullable().optional(),
      rememberLastProject: z.boolean().optional(),
      rememberLastTarget: z.boolean().optional()
    }),
    execute: async (service, args) => {
      const startup = await service.updateStartupSettings(args);
      return result("startupUpdate", "startup settings updated", {
        summary: {
          defaultProject: startup.defaultProject ?? "-",
          defaultHost: startup.defaultHost ?? "-",
          rememberLastProject: startup.rememberLastProject ? "yes" : "no",
          rememberLastTarget: startup.rememberLastTarget ? "yes" : "no"
        }
      });
    }
  },
  uiGet: {
    id: "uiGet",
    description: "Show UI settings.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({}),
    execute: async (service) => {
      const ui = await service.getUiSettings();
      return result("uiGet", "ui settings", {
        summary: {
          language: ui.language,
          theme: ui.theme,
          showTimestamps: ui.showTimestamps ? "yes" : "no"
        }
      });
    }
  },
  uiUpdate: {
    id: "uiUpdate",
    description: "Update UI settings.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: uiSettingsSchema.partial(),
    execute: async (service, args) => {
      const ui = await service.updateUiSettings(args);
      return result("uiUpdate", "ui settings updated", {
        summary: {
          language: ui.language,
          theme: ui.theme,
          showTimestamps: ui.showTimestamps ? "yes" : "no"
        }
      });
    }
  },
  jobsList: {
    id: "jobsList",
    description: "Show recent jobs.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({
      limit: z.number().int().min(1).max(50).default(10)
    }),
    execute: async (service, args) => {
      const jobs = await service.getJobStatus(args.limit);
      return result("jobsList", "job history", {
        summary: {
          active: String(jobs.active.length),
          recent: String(jobs.history.length)
        },
        logs: [
          ...jobs.active.map((job) => `[active] ${job.action} ${job.project}/${job.target} ${job.detail}`.trim()),
          ...jobs.history.map((job) => `[${job.status}] ${job.action} ${job.project}/${job.target} ${job.detail}`.trim())
        ]
      });
    }
  },
  jobsActive: {
    id: "jobsActive",
    description: "Show active jobs only.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({}),
    execute: async (service) => {
      const jobs = await service.getJobStatus();
      return result("jobsActive", "active jobs", {
        summary: {count: String(jobs.active.length)},
        logs: jobs.active.map((job) => `${job.action} ${job.project}/${job.target} ${job.detail}`.trim())
      });
    }
  },
  sessionsList: {
    id: "sessionsList",
    description: "List labsync tmux sessions.",
    channels: ["cli", "tui", "telegram"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({}),
    execute: async (service) => {
      const sessions = await service.listSessions();
      return result("sessionsList", "sessions", {
        summary: {count: String(sessions.length)},
        logs: sessions
      });
    }
  },
  telegramDaemonStatus: {
    id: "telegramDaemonStatus",
    description: "Show telegram daemon status.",
    channels: ["cli", "tui"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({}),
    execute: async () => result("telegramDaemonStatus", "telegram daemon status", {
      summary: {
        status: await telegramStatus()
      }
    })
  },
  telegramDaemonStart: {
    id: "telegramDaemonStart",
    description: "Start the telegram daemon.",
    channels: ["cli", "tui"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({}),
    execute: async () => {
      await startTelegramDaemon();
      return result("telegramDaemonStart", "telegram daemon started");
    }
  },
  telegramDaemonStop: {
    id: "telegramDaemonStop",
    description: "Stop the telegram daemon.",
    channels: ["cli", "tui"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({}),
    execute: async () => {
      await stopTelegramDaemon();
      return result("telegramDaemonStop", "telegram daemon stopped");
    }
  },
  telegramConfigGet: {
    id: "telegramConfigGet",
    description: "Show telegram config.",
    channels: ["cli", "tui"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({}),
    execute: async (service) => {
      const telegram = await service.getTelegramSettings();
      return result("telegramConfigGet", "telegram config", {
        summary: {
          enabled: telegram.enabled ? "yes" : "no",
          botTokenEnv: telegram.botTokenEnv,
          allowedUserIds: telegram.allowedUserIds.join(",") || "-",
          allowedChatIds: telegram.allowedChatIds.join(",") || "-"
        }
      });
    }
  },
  telegramConfigUpdate: {
    id: "telegramConfigUpdate",
    description: "Update telegram config.",
    channels: ["cli", "tui"],
    interactiveAllowed: false,
    authRequired: false,
    argsSchema: z.object({
      enabled: z.boolean().optional(),
      botTokenEnv: z.string().optional(),
      allowedUserIds: z.array(z.number().int()).optional(),
      allowedChatIds: z.array(z.number().int()).optional()
    }),
    execute: async (service, args) => {
      const telegram = await service.updateTelegramSettings(args);
      return result("telegramConfigUpdate", "telegram config updated", {
        summary: {
          enabled: telegram.enabled ? "yes" : "no",
          botTokenEnv: telegram.botTokenEnv,
          allowedUserIds: telegram.allowedUserIds.join(",") || "-",
          allowedChatIds: telegram.allowedChatIds.join(",") || "-"
        }
      });
    }
  }
} satisfies Record<string, ActionSpec>;

export type ActionId = keyof typeof ACTION_REGISTRY;

export function getActionSpec(id: ActionId): ActionSpec {
  return ACTION_REGISTRY[id];
}

export async function executeAction(
  service: LabsyncService,
  id: ActionId,
  rawArgs: unknown,
  execution: ExecutionContext = noopExecution
): Promise<OperationResult> {
  const spec = getActionSpec(id);
  const args = spec.argsSchema.parse(rawArgs);
  return spec.execute(service, args, execution);
}

export function parseAction(value: string) {
  return actionSchema.parse(value);
}
