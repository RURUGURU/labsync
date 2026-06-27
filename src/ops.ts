import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import {resolveModuleSibling} from "./module-paths.js";
import {
  LabsyncError,
  listActiveJobs,
  listRecentJobs,
  loadConfig,
  loadManifest,
  resolveManifestPath,
  resolveProjectPath,
  saveConfig,
  saveManifest
} from "./storage.js";
import {
  createDefaultManifest,
  type AppConfig,
  type HostConfig,
  type Profile,
  type StateJob,
  type TargetConfig
} from "./schemas.js";
import {omitUndefined} from "./command-builders.js";
import {
  ExecaRunner,
  type Logger,
  type ProcessRunner
} from "./process-runner.js";
import {RemoteWorkflow} from "./workflow.js";
import type {
  AuthContext,
  ContextBundle,
  ExecutionContext,
  HostSummary,
  ProjectSummary,
  TargetSummary
} from "./service-types.js";
import type {OperationResult} from "./results.js";

export * from "./command-builders.js";
export * from "./process-runner.js";
export * from "./tmux.js";
export * from "./job-state.js";
export * from "./service-types.js";
export {RemoteWorkflow} from "./workflow.js";

export const REMOTE_SHELL_WORKER_ENTRY = resolveModuleSibling(import.meta.url, "remote-shell-worker.js");

export class LabsyncService {
  private readonly workflow: RemoteWorkflow;

  constructor(
    private readonly runner: ProcessRunner = new ExecaRunner(),
    private readonly logger: Logger = (message) => process.stdout.write(message)
  ) {
    this.workflow = new RemoteWorkflow(runner, logger);
  }

  private log(message: string): void {
    this.logger(message.endsWith("\n") ? message : `${message}\n`);
  }

  async listHosts(): Promise<HostSummary[]> {
    const config = await loadConfig();
    return Object.entries(config.hosts)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, value]) => ({name, ...value}));
  }

  async getHost(name: string): Promise<HostSummary> {
    const config = await loadConfig();
    const host = config.hosts[name];
    if (!host) {
      throw new LabsyncError(`Unknown host: ${name}`);
    }
    return {name, ...host};
  }

  async addHost(name: string, host: HostConfig): Promise<void> {
    const config = await loadConfig();
    config.hosts[name] = host;
    await saveConfig(config);
    this.log(`Registered host ${name} -> ${host.sshAlias}`);
  }

  async updateHost(name: string, patch: Partial<HostConfig>): Promise<HostSummary> {
    const config = await loadConfig();
    if (!config.hosts[name]) {
      throw new LabsyncError(`Unknown host: ${name}`);
    }
    const merged = {...config.hosts[name], ...omitUndefined(patch)};
    config.hosts[name] = merged;
    await saveConfig(config);
    this.log(`Updated host ${name}`);
    return {name, ...merged};
  }

  async removeHost(name: string): Promise<void> {
    const config = await loadConfig();
    delete config.hosts[name];
    await saveConfig(config);
    this.log(`Removed host ${name}`);
  }

  async listProjects(): Promise<ProjectSummary[]> {
    const config = await loadConfig();
    return Object.entries(config.projects)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, value]) => ({
        name,
        path: resolveProjectPath(value.path),
        defaultTarget: value.defaultTarget,
        manifestExists: true
      }));
  }

  async getProject(name: string): Promise<ProjectSummary> {
    const config = await loadConfig();
    const project = config.projects[name];
    if (!project) {
      throw new LabsyncError(`Unknown project: ${name}`);
    }
    return {
      name,
      path: resolveProjectPath(project.path),
      defaultTarget: project.defaultTarget,
      manifestExists: true
    };
  }

  async addProject(name: string, projectPath: string, defaultTarget: string | null): Promise<void> {
    const config = await loadConfig();
    config.projects[name] = {path: resolveProjectPath(projectPath), defaultTarget};
    await saveConfig(config);
    const manifestPath = resolveManifestPath(projectPath);
    try {
      await fs.access(manifestPath);
    } catch {
      await saveManifest(projectPath, createDefaultManifest(path.basename(resolveProjectPath(projectPath))));
    }
    this.log(`Registered project ${name}`);
  }

  async updateProject(name: string, patch: {path?: string; defaultTarget?: string | null}): Promise<ProjectSummary> {
    const config = await loadConfig();
    const current = config.projects[name];
    if (!current) {
      throw new LabsyncError(`Unknown project: ${name}`);
    }
    const updated = {
      path: patch.path ? resolveProjectPath(patch.path) : current.path,
      defaultTarget: patch.defaultTarget === undefined ? current.defaultTarget : patch.defaultTarget
    };
    config.projects[name] = updated;
    await saveConfig(config);
    this.log(`Updated project ${name}`);
    return {
      name,
      path: resolveProjectPath(updated.path),
      defaultTarget: updated.defaultTarget,
      manifestExists: true
    };
  }

  async removeProject(name: string): Promise<void> {
    const config = await loadConfig();
    delete config.projects[name];
    await saveConfig(config);
    this.log(`Removed project ${name}`);
  }

  async listTargets(project: string): Promise<TargetSummary[]> {
    const config = await loadConfig();
    const projectInfo = config.projects[project];
    if (!projectInfo) {
      throw new LabsyncError(`Unknown project: ${project}`);
    }
    const manifest = await loadManifest(projectInfo.path);
    return Object.entries(manifest.targets)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, value]) => {
        const host = config.hosts[value.host];
        if (!host) {
          throw new LabsyncError(`Target ${name} references missing host ${value.host}`);
        }
        return {name, ...value, host};
      });
  }

  async getTarget(project: string, targetName: string): Promise<TargetSummary> {
    const targets = await this.listTargets(project);
    const target = targets.find((item) => item.name === targetName);
    if (!target) {
      throw new LabsyncError(`Unknown target: ${targetName}`);
    }
    return target;
  }

  async addTarget(project: string, targetName: string, target: TargetConfig): Promise<void> {
    const config = await loadConfig();
    const projectInfo = config.projects[project];
    if (!projectInfo) {
      throw new LabsyncError(`Unknown project: ${project}`);
    }
    const manifest = await loadManifest(projectInfo.path);
    manifest.targets[targetName] = target;
    await saveManifest(projectInfo.path, manifest);
    this.log(`Added target ${targetName} to ${project}`);
  }

  async updateTarget(project: string, targetName: string, patch: Partial<TargetConfig>): Promise<TargetSummary> {
    const context = await this.loadContext(project, targetName);
    const merged = {...context.manifest.targets[targetName], ...omitUndefined(patch)};
    context.manifest.targets[targetName] = merged;
    await saveManifest(context.projectPath, context.manifest);
    this.log(`Updated target ${targetName} in ${project}`);
    const host = context.config.hosts[merged.host];
    if (!host) {
      throw new LabsyncError(`Target ${targetName} references missing host ${merged.host}`);
    }
    return {name: targetName, ...merged, host};
  }

  async removeTarget(project: string, targetName: string): Promise<void> {
    const config = await loadConfig();
    const projectInfo = config.projects[project];
    if (!projectInfo) {
      throw new LabsyncError(`Unknown project: ${project}`);
    }
    const manifest = await loadManifest(projectInfo.path);
    delete manifest.targets[targetName];
    await saveManifest(projectInfo.path, manifest);
    if (config.projects[project]?.defaultTarget === targetName) {
      config.projects[project] = {...config.projects[project], defaultTarget: null};
      await saveConfig(config);
    }
    this.log(`Removed target ${targetName} from ${project}`);
  }

  async listProfiles(): Promise<Array<{name: string} & Profile>> {
    const config = await loadConfig();
    return Object.entries(config.profiles)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, value]) => ({name, ...value}));
  }

  async getProfile(name: string): Promise<{name: string} & Profile> {
    const config = await loadConfig();
    const profile = config.profiles[name];
    if (!profile) {
      throw new LabsyncError(`Unknown profile: ${name}`);
    }
    return {name, ...profile};
  }

  async saveProfile(name: string, profile: Profile): Promise<void> {
    const config = await loadConfig();
    config.profiles[name] = profile;
    await saveConfig(config);
    this.log(`Saved profile ${name}`);
  }

  async deleteProfile(name: string): Promise<void> {
    const config = await loadConfig();
    delete config.profiles[name];
    await saveConfig(config);
    this.log(`Deleted profile ${name}`);
  }

  async getStartupSettings(): Promise<AppConfig["startup"]> {
    const config = await loadConfig();
    return config.startup;
  }

  async getUiSettings(): Promise<AppConfig["ui"]> {
    const config = await loadConfig();
    return config.ui;
  }

  async updateStartupSettings(patch: Partial<AppConfig["startup"]>): Promise<AppConfig["startup"]> {
    const config = await loadConfig();
    config.startup = {
      ...config.startup,
      ...patch
    };
    await saveConfig(config);
    this.log("Updated startup settings");
    return config.startup;
  }

  async updateUiSettings(patch: Partial<AppConfig["ui"]>): Promise<AppConfig["ui"]> {
    const config = await loadConfig();
    config.ui = {
      ...config.ui,
      ...patch
    };
    await saveConfig(config);
    this.log("Updated UI settings");
    return config.ui;
  }

  async getTelegramSettings(): Promise<AppConfig["telegram"]> {
    const config = await loadConfig();
    return config.telegram;
  }

  async updateTelegramSettings(patch: Partial<AppConfig["telegram"]>): Promise<AppConfig["telegram"]> {
    const config = await loadConfig();
    config.telegram = {
      ...config.telegram,
      ...patch
    };
    await saveConfig(config);
    this.log("Updated telegram settings");
    return config.telegram;
  }

  async getJobStatus(limit = 10): Promise<{active: StateJob[]; history: StateJob[]}> {
    const [active, history] = await Promise.all([listActiveJobs(), listRecentJobs(limit)]);
    return {active, history};
  }

  async loadContext(projectName: string, targetName?: string): Promise<ContextBundle> {
    return this.workflow.loadContext(projectName, targetName);
  }

  async canUseKeyAuth(host: HostConfig): Promise<boolean> {
    return this.workflow.canUseKeyAuth(host);
  }

  async resolveAuth(host: HostConfig, execution: ExecutionContext): Promise<AuthContext> {
    return this.workflow.resolveAuth(host, execution);
  }

  async doctor(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    return this.workflow.doctor(project, targetName, execution);
  }

  async prepare(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    return this.workflow.prepare(project, targetName, execution);
  }

  async status(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    return this.workflow.status(project, targetName, execution);
  }

  async smoke(project: string, targetName: string | undefined, extraArgs: string[], execution: ExecutionContext): Promise<OperationResult> {
    return this.workflow.smoke(project, targetName, extraArgs, execution);
  }

  async runNamed(project: string, targetName: string | undefined, commandName: string, extraArgs: string[], execution: ExecutionContext): Promise<OperationResult> {
    return this.workflow.runNamed(project, targetName, commandName, extraArgs, execution);
  }

  async shell(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    return this.workflow.shell(project, targetName, execution);
  }

  async remoteShell(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    return this.workflow.remoteShell(project, targetName, execution);
  }

  async attach(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    return this.workflow.attach(project, targetName, execution);
  }

  async listSessions(): Promise<string[]> {
    return this.workflow.listSessions();
  }

  async session(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    return this.workflow.session(project, targetName, execution);
  }

  async codexOpen(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    return this.workflow.codexOpen(project, targetName, execution);
  }

  async codexRun(project: string, targetName: string | undefined, prompt: string, execution: ExecutionContext): Promise<OperationResult> {
    return this.workflow.codexRun(project, targetName, prompt, execution);
  }

  async runProfile(name: string, execution: ExecutionContext): Promise<OperationResult> {
    return this.workflow.runProfile(name, execution);
  }
}
