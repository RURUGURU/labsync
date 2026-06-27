import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type {ZodType} from "zod";

import {
  appConfigSchema,
  appStateSchema,
  createDefaultConfig,
  manifestSchema,
  type AppConfig,
  type AppState,
  type ConversationState,
  type ProjectManifest,
  type StateJob
} from "./schemas.js";

export class LabsyncError extends Error {}

export function resolveAppHome(): string {
  if (process.env.LABSYNC_HOME) {
    return path.resolve(process.env.LABSYNC_HOME);
  }
  if (process.env.APPDATA) {
    return path.join(process.env.APPDATA, "labsync");
  }
  return path.join(os.homedir(), ".labsync");
}

export function resolveRepoRoot(): string {
  if (process.env.LABSYNC_REPO_ROOT) {
    return path.resolve(process.env.LABSYNC_REPO_ROOT);
  }
  return process.cwd();
}

export function resolveConfigPath(): string {
  return path.join(resolveAppHome(), "config.json");
}

export function resolveStatePath(): string {
  return path.join(resolveAppHome(), "state.json");
}

function resolveStateLockPath(): string {
  return path.join(resolveAppHome(), "state.lock");
}

export function resolveTelegramPidPath(): string {
  return path.join(resolveAppHome(), "telegram.pid");
}

function resolveLocksDir(): string {
  return path.join(resolveAppHome(), "locks");
}

async function ensureDir(targetPath: string): Promise<void> {
  await fs.mkdir(targetPath, {recursive: true});
}

async function readJsonFile<T>(
  filePath: string,
  schema: ZodType<T>,
  opts: {onMissing: () => T; syntaxErrorMessage: string}
): Promise<T> {
  try {
    return schema.parse(JSON.parse(await fs.readFile(filePath, "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return opts.onMissing();
    }
    if (error instanceof SyntaxError) {
      throw new LabsyncError(opts.syntaxErrorMessage);
    }
    throw error;
  }
}

async function writeJsonFile<T>(filePath: string, schema: ZodType<T>, value: T): Promise<void> {
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, `${JSON.stringify(schema.parse(value), null, 2)}\n`, "utf8");
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withStateLock<T>(work: () => Promise<T>): Promise<T> {
  const lockPath = resolveStateLockPath();
  await ensureDir(path.dirname(lockPath));
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const handle = await fs.open(lockPath, "wx");
      await handle.close();
      try {
        return await work();
      } finally {
        await fs.rm(lockPath, {force: true});
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }
      await delay(25);
    }
  }
  throw new LabsyncError(`Timed out waiting for state lock: ${lockPath}`);
}

export async function loadConfig(): Promise<AppConfig> {
  const configPath = resolveConfigPath();
  return readJsonFile(configPath, appConfigSchema, {
    onMissing: () => createDefaultConfig(),
    syntaxErrorMessage: `Invalid JSON config: ${configPath}`
  });
}

export async function saveConfig(config: AppConfig): Promise<void> {
  await writeJsonFile(resolveConfigPath(), appConfigSchema, config);
}

export function resolveProjectPath(projectPath: string): string {
  if (path.isAbsolute(projectPath)) {
    return path.normalize(projectPath);
  }
  return path.normalize(path.join(resolveRepoRoot(), projectPath));
}

export function resolveManifestPath(projectPath: string): string {
  return path.join(resolveProjectPath(projectPath), ".labsync", "project.json");
}

export async function loadManifest(projectPath: string): Promise<ProjectManifest> {
  const manifestPath = resolveManifestPath(projectPath);
  return readJsonFile(manifestPath, manifestSchema, {
    onMissing: () => {
      throw new LabsyncError(`Project manifest is missing: ${manifestPath}`);
    },
    syntaxErrorMessage: `Invalid JSON manifest: ${manifestPath}`
  });
}

export async function saveManifest(projectPath: string, manifest: ProjectManifest): Promise<void> {
  await writeJsonFile(resolveManifestPath(projectPath), manifestSchema, manifest);
}

async function readState(): Promise<AppState> {
  const statePath = resolveStatePath();
  return readJsonFile(statePath, appStateSchema, {
    onMissing: () => appStateSchema.parse({}),
    syntaxErrorMessage: `Invalid state file: ${statePath}`
  });
}

async function writeState(state: AppState): Promise<void> {
  await writeJsonFile(resolveStatePath(), appStateSchema, state);
}

export async function loadState(): Promise<AppState> {
  return readState();
}

export async function saveState(state: AppState): Promise<void> {
  await withStateLock(async () => {
    await writeState(state);
  });
}

export async function updateState(updater: (state: AppState) => AppState): Promise<AppState> {
  return withStateLock(async () => {
    const next = updater(await readState());
    await writeState(next);
    return next;
  });
}

export async function listRecentJobs(limit = 10): Promise<StateJob[]> {
  const state = await loadState();
  return state.history.slice(0, limit);
}

export async function listActiveJobs(): Promise<StateJob[]> {
  const state = await loadState();
  return Object.values(state.active).sort((left, right) => right.startedAt.localeCompare(left.startedAt));
}

export async function loadConversation(scope: "tui" | `telegram:${string}`): Promise<ConversationState | null> {
  const state = await loadState();
  if (scope === "tui") {
    return state.conversations.tui;
  }
  return state.conversations.telegram[scope.slice("telegram:".length)] ?? null;
}

export async function saveConversation(scope: "tui" | `telegram:${string}`, conversation: ConversationState | null): Promise<void> {
  await updateState((state) => {
    const next = {...state, conversations: {...state.conversations, telegram: {...state.conversations.telegram}}};
    if (scope === "tui") {
      next.conversations.tui = conversation;
      return next;
    }
    const chatId = scope.slice("telegram:".length);
    if (conversation) {
      next.conversations.telegram[chatId] = conversation;
    } else {
      delete next.conversations.telegram[chatId];
    }
    return next;
  });
}

export async function rememberConversationSelection(
  scope: "tui" | `telegram:${string}`,
  selection: {
    project?: string | null;
    target?: string | null;
  }
): Promise<void> {
  const current = await loadConversation(scope);
  const base: ConversationState = current ?? {
    scope,
    pendingIntent: null,
    awaitingField: null,
    slots: {project: null, target: null, action: null, prompt: null, patch: {}},
    lastProject: null,
    lastTarget: null,
    updatedAt: null
  };
  const projectChanged = selection.project !== undefined && selection.project !== base.lastProject;
  const nextProject = selection.project === undefined ? base.lastProject : selection.project;
  const nextTarget = selection.target !== undefined
    ? selection.target
    : projectChanged
      ? null
      : base.lastTarget;
  await saveConversation(scope, {
    ...base,
    lastProject: nextProject,
    lastTarget: nextTarget,
    updatedAt: new Date().toISOString()
  });
}

export async function acquireLock(key: string): Promise<string> {
  const locksDir = resolveLocksDir();
  await ensureDir(locksDir);
  const lockPath = path.join(locksDir, `${key}.lock`);
  try {
    const handle = await fs.open(lockPath, "wx");
    await handle.close();
    return lockPath;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new LabsyncError(`Another job is already running for ${key}.`);
    }
    throw error;
  }
}

export async function releaseLock(lockPath: string): Promise<void> {
  await fs.rm(lockPath, {force: true});
}
