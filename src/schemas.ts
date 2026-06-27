import {z} from "zod";

export const authModeSchema = z.enum(["auto", "key", "password"]);
export const channelSchema = z.enum(["cli", "tui", "telegram"]);
export const actionSchema = z.enum([
  "doctor",
  "prepare",
  "status",
  "smoke",
  "run",
  "shell",
  "attach",
  "session",
  "codexOpen",
  "codexRun"
]);

export const hostSchema = z.object({
  sshAlias: z.string().min(1),
  displayName: z.string().default(""),
  notes: z.string().default(""),
  defaultRemoteRoot: z.string().nullable().default(null),
  clearAllForwardingsForNonInteractive: z.boolean().default(false),
  manualForwardNotes: z.string().default("")
});

export const projectRegistrationSchema = z.object({
  path: z.string().min(1),
  defaultTarget: z.string().nullable().default(null)
});

export const uiLanguageSchema = z.preprocess((value) => {
  if (value === "ko" || value === "en" || value === "auto") {
    return value;
  }
  if (typeof value === "string") {
    return "auto";
  }
  return value;
}, z.enum(["ko", "en", "auto"]).default("ko"));

export const uiSettingsSchema = z.object({
  language: uiLanguageSchema,
  theme: z.enum(["dark", "light", "system"]).default("dark"),
  showTimestamps: z.boolean().default(true)
});

export const startupSettingsSchema = z.object({
  rememberLastProject: z.boolean().default(true),
  rememberLastTarget: z.boolean().default(true),
  defaultProject: z.string().nullable().default(null),
  defaultHost: z.string().nullable().default(null)
});

export const behaviorSettingsSchema = z.object({
  commandHistorySize: z.number().int().min(1).default(50),
  confirmBeforeShell: z.boolean().default(true),
  confirmBeforeAttach: z.boolean().default(false)
});

export const profileSchema = z.object({
  project: z.string().min(1),
  target: z.string().nullable().default(null),
  action: actionSchema,
  args: z.array(z.string()).default([])
});

export const telegramSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  mode: z.literal("polling").default("polling"),
  botTokenEnv: z.string().default("TELEGRAM_BOT_TOKEN"),
  allowedUserIds: z.array(z.number().int()).default([]),
  allowedChatIds: z.array(z.number().int()).default([])
});

export const stateJobStatusSchema = z.enum(["running", "success", "error"]);

export const stateJobSchema = z.object({
  id: z.string().min(1),
  key: z.string().min(1),
  action: z.string().min(1),
  project: z.string().min(1),
  target: z.string().min(1),
  status: stateJobStatusSchema,
  startedAt: z.string().min(1),
  endedAt: z.string().nullable().default(null),
  detail: z.string().default(""),
  summary: z.record(z.string(), z.string()).default({}),
  nextSteps: z.array(z.string()).default([]),
  sessionName: z.string().nullable().default(null),
  errorCode: z.string().nullable().default(null)
});

export const conversationFieldSchema = z.enum([
  "project",
  "target",
  "prompt",
  "language",
  "theme"
]);

export const conversationSlotsSchema = z.object({
  project: z.string().nullable().default(null),
  target: z.string().nullable().default(null),
  action: z.string().nullable().default(null),
  prompt: z.string().nullable().default(null),
  patch: z.record(z.string(), z.string()).default({})
});

export const conversationStateSchema = z.object({
  scope: z.string().min(1),
  pendingIntent: z.string().nullable().default(null),
  awaitingField: conversationFieldSchema.nullable().default(null),
  slots: conversationSlotsSchema.default({
    project: null,
    target: null,
    action: null,
    prompt: null,
    patch: {}
  }),
  lastProject: z.string().nullable().default(null),
  lastTarget: z.string().nullable().default(null),
  updatedAt: z.string().nullable().default(null)
});

export const appStateSchema = z.object({
  active: z.record(z.string(), stateJobSchema).default({}),
  history: z.array(stateJobSchema).default([]),
  conversations: z.object({
    tui: conversationStateSchema.nullable().default(null),
    telegram: z.record(z.string(), conversationStateSchema).default({})
  }).default({
    tui: null,
    telegram: {}
  })
});

export const appConfigSchema = z.object({
  hosts: z.record(z.string(), hostSchema).default({}),
  projects: z.record(z.string(), projectRegistrationSchema).default({}),
  ui: uiSettingsSchema.default({
    language: "ko",
    theme: "dark",
    showTimestamps: true
  }),
  startup: startupSettingsSchema.default({
    rememberLastProject: true,
    rememberLastTarget: true,
    defaultProject: null,
    defaultHost: null
  }),
  behavior: behaviorSettingsSchema.default({
    commandHistorySize: 50,
    confirmBeforeShell: true,
    confirmBeforeAttach: false
  }),
  profiles: z.record(z.string(), profileSchema).default({}),
  telegram: telegramSettingsSchema.default({
    enabled: false,
    mode: "polling",
    botTokenEnv: "TELEGRAM_BOT_TOKEN",
    allowedUserIds: [],
    allowedChatIds: []
  })
});

export const targetSchema = z.object({
  host: z.string().min(1),
  remotePath: z.string().min(1),
  condaEnv: z.string().min(1)
});

export const syncSettingsSchema = z.object({
  engine: z.literal("scp-tar").default("scp-tar"),
  exclude: z.array(z.string()).default([]),
  pullPaths: z.array(z.string()).default([]),
  pushBefore: z.array(actionSchema).default(["prepare", "smoke", "run", "codexRun"])
});

export const manifestSchema = z.object({
  project: z.string().min(1),
  targets: z.record(z.string(), targetSchema).default({}),
  sync: syncSettingsSchema.default({
    engine: "scp-tar",
    exclude: [],
    pullPaths: [],
    pushBefore: ["prepare", "smoke", "run", "codexRun"]
  }),
  commands: z.record(z.string(), z.string()).default({}),
  codex: z.object({
    cwd: z.string().default(".")
  }).default({cwd: "."})
});

export type AuthMode = z.infer<typeof authModeSchema>;
export type ChannelName = z.infer<typeof channelSchema>;
export type HostConfig = z.infer<typeof hostSchema>;
export type ProjectRegistration = z.infer<typeof projectRegistrationSchema>;
export type UiLanguage = z.infer<typeof uiLanguageSchema>;
export type UiSettings = z.infer<typeof uiSettingsSchema>;
export type StartupSettings = z.infer<typeof startupSettingsSchema>;
export type BehaviorSettings = z.infer<typeof behaviorSettingsSchema>;
export type Profile = z.infer<typeof profileSchema>;
export type TelegramSettings = z.infer<typeof telegramSettingsSchema>;
export type AppConfig = z.infer<typeof appConfigSchema>;
export type TargetConfig = z.infer<typeof targetSchema>;
export type SyncSettings = z.infer<typeof syncSettingsSchema>;
export type ProjectManifest = z.infer<typeof manifestSchema>;
export type LabsyncAction = z.infer<typeof actionSchema>;
export type StateJobStatus = z.infer<typeof stateJobStatusSchema>;
export type StateJob = z.infer<typeof stateJobSchema>;
export type ConversationField = z.infer<typeof conversationFieldSchema>;
export type ConversationSlots = z.infer<typeof conversationSlotsSchema>;
export type ConversationState = z.infer<typeof conversationStateSchema>;
export type AppState = z.infer<typeof appStateSchema>;

export function createDefaultConfig(): AppConfig {
  return appConfigSchema.parse({});
}

export function createDefaultManifest(project: string): ProjectManifest {
  return manifestSchema.parse({project});
}
