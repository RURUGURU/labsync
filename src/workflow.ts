import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import {randomUUID} from "node:crypto";

import {
  acquireLock,
  LabsyncError,
  loadConfig,
  loadManifest,
  loadState,
  releaseLock,
  resolveManifestPath,
  resolveProjectPath
} from "./storage.js";
import {createOperationResult, type OperationResult} from "./results.js";
import {
  authModeSchema,
  type AuthMode,
  type HostConfig,
  type LabsyncAction,
  type StateJob
} from "./schemas.js";
import {
  buildCodexOpenCommand,
  buildCodexRunCommand,
  buildInternalRemoteShellCommand,
  buildRemoteBashScript,
  buildRemoteWindowShellCommand,
  buildScpDownloadArgs,
  buildScpUploadArgs,
  buildSshArgs,
  buildTarCreateArgs,
  buildTmuxSessionName,
  parseSummaryOutput,
  quoteRemotePath,
  remoteParent,
  sanitizeName,
  shellJoin,
  shellQuote
} from "./command-builders.js";
import {
  ensureBinary,
  ExecaRunner,
  findBinary,
  ensureSuccess,
  type CommandOptions,
  type CommandResult,
  type Logger,
  type ProcessRunner
} from "./process-runner.js";
import {TmuxManager} from "./tmux.js";
import {appendStateJob, finishStateJob, type JobHandle} from "./job-state.js";
import type {
  AuthContext,
  ContextBundle,
  ExecutionContext
} from "./service-types.js";

type RemoteRuntimeResult = {
  createdCondaEnv: boolean;
};

type RemoteRunResult = {
  createdCondaEnv: boolean;
  bootstrapped: boolean;
  pushed: boolean;
  pulledArtifacts: string[];
};

export class RemoteWorkflow {
  constructor(
    private readonly runner: ProcessRunner = new ExecaRunner(),
    private readonly logger: Logger = (message) => process.stdout.write(message)
  ) {}

  private log(message: string): void {
    this.logger(message.endsWith("\n") ? message : `${message}\n`);
  }

  private createBufferedLogger(external?: Logger): {logger: Logger; logs: string[]} {
    const logs: string[] = [];
    return {
      logs,
      logger: (message) => {
        const normalized = message.replace(/\r/g, "");
        logs.push(...normalized.split("\n").filter(Boolean));
        (external ?? this.logger)(message);
      }
    };
  }

  private createResult(actionId: string, title: string, context: {
    project?: string | null;
    target?: string | null;
    host?: string | null;
  } = {}, patch: Partial<OperationResult> = {}): OperationResult {
    return createOperationResult(actionId, title, {
      project: context.project ?? null,
      target: context.target ?? null,
      host: context.host ?? null,
      ...patch
    });
  }

  private async beginTargetJob(project: string, target: string, action: string, detail = ""): Promise<JobHandle> {
    const key = sanitizeName(`${project}-${target}`);
    const lockPath = await acquireLock(key);
    const record: StateJob = {
      id: randomUUID(),
      key,
      action,
      project,
      target,
      status: "running",
      startedAt: new Date().toISOString(),
      endedAt: null,
      detail,
      summary: {},
      nextSteps: [],
      sessionName: null,
      errorCode: null
    };
    await appendStateJob(record);
    return {key, lockPath, record};
  }

  private async completeTargetJob(job: JobHandle, result: OperationResult): Promise<void> {
    try {
      await finishStateJob(job.key, "success", result.title, {
        summary: result.summary,
        nextSteps: result.nextSteps,
        sessionName: result.sessionName,
        errorCode: result.errorCode
      });
    } finally {
      await releaseLock(job.lockPath);
    }
  }

  private async failTargetJob(job: JobHandle, error: unknown, patch: Partial<StateJob> = {}): Promise<void> {
    try {
      await finishStateJob(job.key, "error", error instanceof Error ? error.message : String(error), patch);
    } finally {
      await releaseLock(job.lockPath);
    }
  }

  private async withTargetOperation(
    project: string,
    target: string,
    action: string,
    operation: (job: JobHandle) => Promise<OperationResult>
  ): Promise<OperationResult> {
    const job = await this.beginTargetJob(project, target, action);
    try {
      const result = await operation(job);
      result.jobId = job.record.id;
      result.startedAt = job.record.startedAt;
      result.endedAt = new Date().toISOString();
      await this.completeTargetJob(job, result);
      return result;
    } catch (error) {
      await this.failTargetJob(job, error);
      throw error;
    }
  }

  async loadContext(projectName: string, targetName?: string): Promise<ContextBundle> {
    const config = await loadConfig();
    const projectInfo = config.projects[projectName];
    if (!projectInfo) {
      throw new LabsyncError(`Unknown project: ${projectName}`);
    }
    const projectPath = resolveProjectPath(projectInfo.path);
    const manifest = await loadManifest(projectPath);
    const resolvedTarget = targetName ?? projectInfo.defaultTarget ?? Object.keys(manifest.targets)[0];
    if (!resolvedTarget) {
      throw new LabsyncError(`Project ${projectName} has no targets in ${resolveManifestPath(projectPath)}`);
    }
    const target = manifest.targets[resolvedTarget];
    if (!target) {
      throw new LabsyncError(`Unknown target: ${resolvedTarget}`);
    }
    const host = config.hosts[target.host];
    if (!host) {
      throw new LabsyncError(`Target ${resolvedTarget} references missing host ${target.host}`);
    }
    return {
      config,
      projectName,
      projectPath,
      manifest,
      targetName: resolvedTarget,
      target: {...target, host}
    };
  }

  async canUseKeyAuth(host: HostConfig): Promise<boolean> {
    const result = await this.runner.run("ssh", [...buildSshArgs(host, {batchMode: true}), "true"], {captureOutput: true});
    return result.exitCode === 0;
  }

  async resolveAuth(host: HostConfig, execution: ExecutionContext): Promise<AuthContext> {
    const mode = authModeSchema.parse(execution.authMode);
    if (mode === "key") {
      const keyAvailable = await this.canUseKeyAuth(host);
      if (!keyAvailable) {
        throw new LabsyncError(`SSH key auth failed for ${host.sshAlias}`);
      }
      return {selectedAuth: "key", password: null, passwordSource: "none", keyAvailable};
    }
    if (mode === "password") {
      const password = execution.password ?? process.env.REMOTE_PASSWORD ?? null;
      if (!password) {
        throw new LabsyncError(`Password auth requested for ${host.sshAlias}, but no REMOTE_PASSWORD or in-memory password was provided.`);
      }
      if (execution.nonInteractive && !process.env.REMOTE_PASSWORD && execution.password) {
        throw new LabsyncError("Non-interactive executions only allow environment-backed passwords.");
      }
      return {
        selectedAuth: "password",
        password,
        passwordSource: execution.password ? "memory" : process.env.REMOTE_PASSWORD ? "env" : "none",
        keyAvailable: false
      };
    }
    const keyAvailable = await this.canUseKeyAuth(host);
    if (mode === "auto" && keyAvailable) {
      return {selectedAuth: "key", password: null, passwordSource: "none", keyAvailable};
    }
    const password = execution.password ?? process.env.REMOTE_PASSWORD ?? null;
    if (!password) {
      throw new LabsyncError(`Password auth requested for ${host.sshAlias}, but no REMOTE_PASSWORD or in-memory password was provided.`);
    }
    if (execution.nonInteractive && !process.env.REMOTE_PASSWORD && execution.password) {
      throw new LabsyncError("Non-interactive executions only allow environment-backed passwords.");
    }
    return {
      selectedAuth: "password",
      password,
      passwordSource: execution.password ? "memory" : process.env.REMOTE_PASSWORD ? "env" : "none",
      keyAvailable
    };
  }

  private async runCommand(command: string, args: string[], auth: AuthContext, logger: Logger, options: CommandOptions = {}): Promise<CommandResult> {
    this.log(`$ ${shellJoin([command, ...args])}`);
    if (auth.selectedAuth === "password" && auth.password) {
      const result = await this.runner.runWithPassword(command, args, auth.password, logger, options);
      if (result.exitCode !== 0) {
        throw new LabsyncError(`Command failed: ${shellJoin([command, ...args])}`);
      }
      return result;
    }
    const result = await this.runner.run(command, args, {...options, captureOutput: true});
    if (result.stdout) {
      this.log(result.stdout);
    }
    if (result.stderr) {
      this.log(result.stderr);
    }
    if (result.exitCode !== 0) {
      throw new LabsyncError(`Command failed: ${shellJoin([command, ...args])}`);
    }
    return result;
  }

  private async runInteractiveCommand(command: string, args: string[], auth: AuthContext, logger: Logger, options: CommandOptions = {}): Promise<number> {
    this.log(`$ ${shellJoin([command, ...args])}`);
    if (auth.selectedAuth === "password" && auth.password) {
      const code = await this.runner.runInteractiveWithPassword(command, args, auth.password, logger, options);
      if (code !== 0) {
        throw new LabsyncError(`Interactive command failed: ${shellJoin([command, ...args])}`);
      }
      return code;
    }
    const code = await this.runner.runInteractive(command, args, options);
    if (code !== 0) {
      throw new LabsyncError(`Interactive command failed: ${shellJoin([command, ...args])}`);
    }
    return code;
  }

  private async runRemoteScript(host: HostConfig, auth: AuthContext, logger: Logger, script: string): Promise<CommandResult> {
    return this.runCommand("ssh", [...buildSshArgs(host, {batchMode: auth.selectedAuth === "key"}), ...buildRemoteBashScript(script)], auth, logger);
  }

  private async ensureRemoteRuntime(context: ContextBundle, auth: AuthContext, logger: Logger): Promise<RemoteRuntimeResult> {
    const script = [
      "set -euo pipefail",
      `PROJECT_ROOT=${quoteRemotePath(context.target.remotePath)}`,
      `CONDA_ENV=${shellQuote(context.target.condaEnv)}`,
      "mkdir -p \"$PROJECT_ROOT\"",
      "cd \"$PROJECT_ROOT\"",
      "if ! command -v conda >/dev/null 2>&1; then",
      "  echo 'conda is required on the remote host.' >&2",
      "  exit 1",
      "fi",
      "CONDA_BASE=$(conda info --base)",
      "source \"$CONDA_BASE/etc/profile.d/conda.sh\"",
      "if conda env list | awk '{print $1}' | grep -qx \"$CONDA_ENV\"; then",
      "  echo 'conda_env_created=no'",
      "else",
      "  conda create -y -n \"$CONDA_ENV\" python=3.12 >/dev/null",
      "  echo 'conda_env_created=yes'",
      "fi"
    ].join("\n");
    const result = await this.runRemoteScript(context.target.host, auth, logger, script);
    return {
      createdCondaEnv: result.stdout.includes("conda_env_created=yes")
    };
  }

  private async executeRemoteCommand(context: ContextBundle, auth: AuthContext, logger: Logger, command: string, extraArgs: string[]): Promise<void> {
    const joined = extraArgs.length > 0 ? `${command} ${shellJoin(extraArgs)}` : command;
    const script = [
      "set -euo pipefail",
      `PROJECT_ROOT=${quoteRemotePath(context.target.remotePath)}`,
      `CONDA_ENV=${shellQuote(context.target.condaEnv)}`,
      "cd \"$PROJECT_ROOT\"",
      "CONDA_BASE=$(conda info --base)",
      "source \"$CONDA_BASE/etc/profile.d/conda.sh\"",
      "conda activate \"$CONDA_ENV\"",
      joined
    ].join("\n");
    await this.runRemoteScript(context.target.host, auth, logger, script);
  }

  private async pushProject(context: ContextBundle, auth: AuthContext, logger: Logger): Promise<void> {
    if (context.manifest.sync.engine !== "scp-tar") {
      throw new LabsyncError(`Unsupported sync engine: ${context.manifest.sync.engine}`);
    }
    await ensureBinary("tar", this.runner);
    await ensureBinary("scp", this.runner);
    const tempBase = path.join(os.tmpdir(), `labsync-${sanitizeName(context.projectName)}-${Date.now()}`);
    const localArchive = `${tempBase}.tgz`;
    const remoteArchive = `~/.labsync/tmp/${sanitizeName(context.projectName)}-${Date.now()}.tgz`;
    try {
      const tarResult = await this.runner.run("tar", buildTarCreateArgs(context.projectPath, localArchive, context.manifest.sync.exclude), {
        captureOutput: true
      });
      await ensureSuccess(tarResult, `Failed to create project archive for ${context.projectName}`);
      const prepScript = [
        "set -euo pipefail",
        "mkdir -p \"$HOME/.labsync/tmp\"",
        `mkdir -p ${quoteRemotePath(remoteParent(context.target.remotePath))}`,
        `mkdir -p ${quoteRemotePath(context.target.remotePath)}`
      ].join("\n");
      await this.runRemoteScript(context.target.host, auth, logger, prepScript);
      await this.runCommand("scp", buildScpUploadArgs(localArchive, context.target.host, remoteArchive), auth, logger);
      const extractScript = [
        "set -euo pipefail",
        `PROJECT_ROOT=${quoteRemotePath(context.target.remotePath)}`,
        `ARCHIVE=${quoteRemotePath(remoteArchive)}`,
        "mkdir -p \"$PROJECT_ROOT\"",
        "tar -xzf \"$ARCHIVE\" -C \"$PROJECT_ROOT\"",
        "rm -f \"$ARCHIVE\""
      ].join("\n");
      await this.runRemoteScript(context.target.host, auth, logger, extractScript);
    } finally {
      await fs.rm(localArchive, {force: true});
    }
  }

  private async pullArtifacts(context: ContextBundle, auth: AuthContext, logger: Logger): Promise<string[]> {
    if (context.manifest.sync.pullPaths.length === 0) {
      return [];
    }
    await ensureBinary("tar", this.runner);
    await ensureBinary("scp", this.runner);
    const remoteArchive = `~/.labsync/tmp/${sanitizeName(context.projectName)}-pull-${Date.now()}.tgz`;
    const localArchive = path.join(os.tmpdir(), `labsync-${sanitizeName(context.projectName)}-pull-${Date.now()}.tgz`);
    const loopEntries = context.manifest.sync.pullPaths
      .map((item) => shellQuote(item))
      .join(" ");
    const script = [
      "set -euo pipefail",
      `PROJECT_ROOT=${quoteRemotePath(context.target.remotePath)}`,
      `ARCHIVE=${quoteRemotePath(remoteArchive)}`,
      "cd \"$PROJECT_ROOT\"",
      "EXISTING=()",
      `for item in ${loopEntries}; do`,
      "  if [ -e \"$item\" ]; then EXISTING+=(\"$item\"); fi",
      "done",
      "if [ ${#EXISTING[@]} -eq 0 ]; then",
      "  echo 'pull_paths=none'",
      "  exit 0",
      "fi",
      "tar -czf \"$ARCHIVE\" \"${EXISTING[@]}\"",
      "echo 'pull_paths=ready'"
    ].join("\n");
    const prep = await this.runRemoteScript(context.target.host, auth, logger, script);
    if (!prep.stdout.includes("pull_paths=ready")) {
      return [];
    }
    try {
      await this.runCommand("scp", buildScpDownloadArgs(context.target.host, remoteArchive, localArchive), auth, logger);
      const extract = await this.runner.run("tar", ["-xzf", localArchive, "-C", context.projectPath], {captureOutput: true});
      await ensureSuccess(extract, `Failed to extract pulled artifacts for ${context.projectName}`);
      await this.runRemoteScript(context.target.host, auth, logger, `rm -f ${quoteRemotePath(remoteArchive)}`);
      return context.manifest.sync.pullPaths;
    } finally {
      await fs.rm(localArchive, {force: true});
    }
  }

  private async runRemoteNamedCommand(context: ContextBundle, auth: AuthContext, logger: Logger, action: LabsyncAction, command: string, extraArgs: string[] = []): Promise<RemoteRunResult> {
    let pushed = false;
    let bootstrapped = false;
    if (context.manifest.sync.pushBefore.includes(action)) {
      await this.pushProject(context, auth, logger);
      pushed = true;
    }
    const runtime = await this.ensureRemoteRuntime(context, auth, logger);
    if ((action === "prepare" || runtime.createdCondaEnv) && context.manifest.commands.bootstrap) {
      await this.executeRemoteCommand(context, auth, logger, context.manifest.commands.bootstrap, []);
      bootstrapped = true;
    }
    if (action !== "prepare") {
      await this.executeRemoteCommand(context, auth, logger, command, extraArgs);
    }
    const pulledArtifacts = await this.pullArtifacts(context, auth, logger);
    return {
      createdCondaEnv: runtime.createdCondaEnv,
      bootstrapped,
      pushed,
      pulledArtifacts
    };
  }

  async doctor(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    const context = await this.loadContext(project, targetName);
    const capture = this.createBufferedLogger(execution.logger);
    const auth = await this.resolveAuth(context.target.host, execution);
    const summary: Record<string, string> = {
      project: context.manifest.project,
      repo_root: context.projectPath,
      target: context.targetName,
      host: context.target.host.sshAlias,
      remote_path: context.target.remotePath,
      selected_auth: auth.selectedAuth
    };
    const binaries = ["ssh", "scp", "tar", "tmux", "codex"];
    const located = await Promise.all(binaries.map((binary) => findBinary(binary, this.runner)));
    binaries.forEach((binary, index) => {
      summary[binary] = located[index] ?? "missing";
    });
    const aliasResult = await this.runner.run("ssh", ["-G", context.target.host.sshAlias], {captureOutput: true});
    summary.ssh_alias_configured = aliasResult.exitCode === 0 ? "yes" : "no";
    const remoteScript = [
      "set -euo pipefail",
      `ROOT=${quoteRemotePath(remoteParent(context.target.remotePath))}`,
      `PROJECT_ROOT=${quoteRemotePath(context.target.remotePath)}`,
      "printf 'remote_home=%s\n' \"$HOME\"",
      "printf 'remote_root=%s\n' \"$ROOT\"",
      "if [ -d \"$ROOT\" ]; then printf 'remote_root_exists=yes\n'; else printf 'remote_root_exists=no\n'; fi",
      "if [ -d \"$PROJECT_ROOT\" ]; then printf 'remote_project_exists=yes\n'; else printf 'remote_project_exists=no\n'; fi",
      "if command -v conda >/dev/null 2>&1; then printf 'conda_path=%s\n' \"$(command -v conda)\"; else printf 'conda_path=missing\n'; fi",
      "if command -v tar >/dev/null 2>&1; then printf 'tar_path=%s\n' \"$(command -v tar)\"; else printf 'tar_path=missing\n'; fi"
    ].join("\n");
    const result = await this.runRemoteScript(context.target.host, auth, capture.logger, remoteScript);
    Object.assign(summary, parseSummaryOutput(result.stdout));
    return this.createResult("doctor", "doctor completed", {
      project: context.projectName,
      target: context.targetName,
      host: context.target.host.sshAlias
    }, {
      summary,
      logs: capture.logs,
      nextSteps: [
        `labsync prepare --project ${context.projectName} --target ${context.targetName}`,
        `labsync status --project ${context.projectName} --target ${context.targetName}`
      ]
    });
  }

  async prepare(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    const context = await this.loadContext(project, targetName);
    return this.withTargetOperation(context.projectName, context.targetName, "prepare", async () => {
      const auth = await this.resolveAuth(context.target.host, execution);
      const capture = this.createBufferedLogger(execution.logger);
      const remote = await this.runRemoteNamedCommand(context, auth, capture.logger, "prepare", "", []);
      return this.createResult("prepare", "prepare completed", {
        project: context.projectName,
        target: context.targetName,
        host: context.target.host.sshAlias
      }, {
        summary: {
          remote_path: context.target.remotePath,
          conda_env: context.target.condaEnv,
          sync: remote.pushed ? "pushed" : "skipped",
          bootstrap: remote.bootstrapped ? "ran" : "unchanged",
          conda_env_created: remote.createdCondaEnv ? "yes" : "no"
        },
        logs: capture.logs,
        artifacts: remote.pulledArtifacts,
        nextSteps: [
          `labsync status --project ${context.projectName} --target ${context.targetName}`,
          `labsync smoke --project ${context.projectName} --target ${context.targetName}`
        ]
      });
    });
  }

  async status(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    const context = await this.loadContext(project, targetName);
    const auth = await this.resolveAuth(context.target.host, execution);
    const capture = this.createBufferedLogger(execution.logger);
    const tmux = new TmuxManager(this.runner, this.logger);
    const session = buildTmuxSessionName(context.projectName, context.targetName);
    const state = await loadState();
    const busy = state.active[sanitizeName(`${context.projectName}-${context.targetName}`)] ? "yes" : "no";
    const script = [
      "set -euo pipefail",
      `PROJECT_ROOT=${quoteRemotePath(context.target.remotePath)}`,
      `CONDA_ENV=${shellQuote(context.target.condaEnv)}`,
      "printf 'remote_project=%s\n' \"$PROJECT_ROOT\"",
      "if [ -d \"$PROJECT_ROOT\" ]; then printf 'remote_project_exists=yes\n'; else printf 'remote_project_exists=no\n'; fi",
      "if command -v conda >/dev/null 2>&1; then",
      "  CONDA_BASE=$(conda info --base)",
      "  source \"$CONDA_BASE/etc/profile.d/conda.sh\"",
      "  if conda env list | awk '{print $1}' | grep -qx \"$CONDA_ENV\"; then",
      "    printf 'conda_env_exists=yes\n'",
      "  else",
      "    printf 'conda_env_exists=no\n'",
      "  fi",
      "else",
      "  printf 'conda_env_exists=unknown\n'",
      "fi",
      "if [ -f metrics.json ]; then printf 'metrics_json=yes\n'; else printf 'metrics_json=no\n'; fi",
      "if [ -d checkpoints ]; then printf 'checkpoints=yes\n'; else printf 'checkpoints=no\n'; fi",
      "if [ -d runs ]; then printf 'runs=yes\n'; else printf 'runs=no\n'; fi"
    ].join("\n");
    const result = await this.runRemoteScript(context.target.host, auth, capture.logger, script);
    const summary = {
      session,
      tmux_session_exists: (await tmux.hasSession(session)) ? "yes" : "no",
      busy,
      ...parseSummaryOutput(result.stdout)
    };
    return this.createResult("status", "status completed", {
      project: context.projectName,
      target: context.targetName,
      host: context.target.host.sshAlias
    }, {
      summary,
      logs: capture.logs,
      sessionName: session,
      nextSteps: [
        `labsync attach --project ${context.projectName} --target ${context.targetName}`,
        `labsync codex open --project ${context.projectName} --target ${context.targetName}`
      ]
    });
  }

  async smoke(project: string, targetName: string | undefined, extraArgs: string[], execution: ExecutionContext): Promise<OperationResult> {
    const context = await this.loadContext(project, targetName);
    const smokeCommand = context.manifest.commands.smoke;
    if (!smokeCommand) {
      throw new LabsyncError(`Project ${project} does not define commands.smoke`);
    }
    return this.withTargetOperation(context.projectName, context.targetName, "smoke", async () => {
      const auth = await this.resolveAuth(context.target.host, execution);
      const capture = this.createBufferedLogger(execution.logger);
      const remote = await this.runRemoteNamedCommand(context, auth, capture.logger, "smoke", smokeCommand, extraArgs);
      return this.createResult("smoke", "smoke completed", {
        project: context.projectName,
        target: context.targetName,
        host: context.target.host.sshAlias
      }, {
        summary: {
          command: smokeCommand,
          args: extraArgs.join(" ") || "-",
          sync: remote.pushed ? "pushed" : "skipped",
          bootstrap: remote.bootstrapped ? "ran" : "unchanged",
          conda_env_created: remote.createdCondaEnv ? "yes" : "no",
          artifact_count: String(remote.pulledArtifacts.length)
        },
        logs: capture.logs,
        artifacts: remote.pulledArtifacts,
        nextSteps: [
          `labsync status --project ${context.projectName} --target ${context.targetName}`,
          `labsync attach --project ${context.projectName} --target ${context.targetName}`
        ]
      });
    });
  }

  async runNamed(project: string, targetName: string | undefined, commandName: string, extraArgs: string[], execution: ExecutionContext): Promise<OperationResult> {
    const context = await this.loadContext(project, targetName);
    const command = context.manifest.commands[commandName];
    if (!command) {
      throw new LabsyncError(`Unknown manifest command: ${commandName}`);
    }
    return this.withTargetOperation(context.projectName, context.targetName, "run", async () => {
      const auth = await this.resolveAuth(context.target.host, execution);
      const capture = this.createBufferedLogger(execution.logger);
      const remote = await this.runRemoteNamedCommand(context, auth, capture.logger, "run", command, extraArgs);
      return this.createResult("run", `run ${commandName} completed`, {
        project: context.projectName,
        target: context.targetName,
        host: context.target.host.sshAlias
      }, {
        summary: {
          command_name: commandName,
          command,
          args: extraArgs.join(" ") || "-",
          sync: remote.pushed ? "pushed" : "skipped",
          bootstrap: remote.bootstrapped ? "ran" : "unchanged",
          conda_env_created: remote.createdCondaEnv ? "yes" : "no",
          artifact_count: String(remote.pulledArtifacts.length)
        },
        logs: capture.logs,
        artifacts: remote.pulledArtifacts,
        nextSteps: [
          `labsync status --project ${context.projectName} --target ${context.targetName}`
        ]
      });
    });
  }

  async shell(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    const context = await this.loadContext(project, targetName);
    const auth = await this.resolveAuth(context.target.host, execution);
    const capture = this.createBufferedLogger(execution.logger);
    const script = `cd ${quoteRemotePath(context.target.remotePath)} && exec bash -l`;
    await this.runInteractiveCommand("ssh", [...buildSshArgs(context.target.host, {forceTty: true, preserveForwardings: true}), script], auth, capture.logger);
    return this.createResult("shell", "shell completed", {
      project: context.projectName,
      target: context.targetName,
      host: context.target.host.sshAlias
    }, {
      logs: capture.logs,
      summary: {
        remote_path: context.target.remotePath
      }
    });
  }

  async remoteShell(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    return this.shell(project, targetName, execution);
  }

  async attach(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    const context = await this.loadContext(project, targetName);
    const auth = await this.resolveAuth(context.target.host, execution);
    const tmux = new TmuxManager(this.runner, this.logger);
    const session = buildTmuxSessionName(context.projectName, context.targetName);
    await tmux.ensureSession(session, context.projectPath);
    const env = auth.selectedAuth === "password" && auth.password
      ? {
          LABSYNC_REMOTE_PASSWORD: auth.password,
          LABSYNC_REMOTE_PROJECT: context.projectName,
          LABSYNC_REMOTE_TARGET: context.targetName,
          LABSYNC_REMOTE_AUTH: "password"
        }
      : undefined;
    const remoteCommand = auth.selectedAuth === "password"
      ? buildInternalRemoteShellCommand()
      : buildRemoteWindowShellCommand(context.target);
    await tmux.ensureWindow(session, "remote", remoteCommand, context.projectPath, env);
    await tmux.selectWindow(session, "remote");
    if (process.stdout.isTTY) {
      await tmux.attach(session);
    } else {
      this.log(`tmux session ready: ${session}:remote`);
    }
    return this.createResult("attach", "attach completed", {
      project: context.projectName,
      target: context.targetName,
      host: context.target.host.sshAlias
    }, {
      summary: {
        session,
        window: "remote",
        auth: auth.selectedAuth
      },
      sessionName: session,
      nextSteps: [
        `labsync session --project ${context.projectName} --target ${context.targetName}`,
        `labsync codex open --project ${context.projectName} --target ${context.targetName}`
      ]
    });
  }

  async listSessions(): Promise<string[]> {
    const tmux = new TmuxManager(this.runner, this.logger);
    return tmux.listSessions();
  }

  async session(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    return this.attach(project, targetName, execution);
  }

  async codexOpen(project: string, targetName: string | undefined, execution: ExecutionContext): Promise<OperationResult> {
    const context = await this.loadContext(project, targetName);
    await this.resolveAuth(context.target.host, execution);
    const tmux = new TmuxManager(this.runner, this.logger);
    const session = buildTmuxSessionName(context.projectName, context.targetName);
    await tmux.ensureSession(session, context.projectPath);
    await tmux.ensureWindow(session, "codex", buildCodexOpenCommand(path.resolve(context.projectPath, context.manifest.codex.cwd)), context.projectPath);
    await tmux.selectWindow(session, "codex");
    if (process.stdout.isTTY) {
      await tmux.attach(session);
    } else {
      this.log(`tmux window ready: ${session}:codex`);
    }
    return this.createResult("codexOpen", "codex open completed", {
      project: context.projectName,
      target: context.targetName,
      host: context.target.host.sshAlias
    }, {
      summary: {
        session,
        window: "codex",
        cwd: path.resolve(context.projectPath, context.manifest.codex.cwd)
      },
      sessionName: session,
      nextSteps: [
        `labsync codex run --project ${context.projectName} --target ${context.targetName} --prompt "your prompt"`
      ]
    });
  }

  async codexRun(project: string, targetName: string | undefined, prompt: string, execution: ExecutionContext): Promise<OperationResult> {
    const context = await this.loadContext(project, targetName);
    return this.withTargetOperation(context.projectName, context.targetName, "codexRun", async () => {
      await this.resolveAuth(context.target.host, execution);
      const tmux = new TmuxManager(this.runner, this.logger);
      const session = buildTmuxSessionName(context.projectName, context.targetName);
      await tmux.ensureSession(session, context.projectPath);
      await tmux.runInWindow(session, "codex-run", buildCodexRunCommand(path.resolve(context.projectPath, context.manifest.codex.cwd), prompt), context.projectPath);
      await tmux.selectWindow(session, "codex-run");
      if (process.stdout.isTTY) {
        await tmux.attach(session);
      } else {
        this.log(`tmux window ready: ${session}:codex-run`);
      }
      return this.createResult("codexRun", "codex run queued", {
        project: context.projectName,
        target: context.targetName,
        host: context.target.host.sshAlias
      }, {
        summary: {
          session,
          window: "codex-run",
          prompt
        },
        sessionName: session,
        nextSteps: [
          `labsync attach --project ${context.projectName} --target ${context.targetName}`
        ]
      });
    });
  }

  async runProfile(name: string, execution: ExecutionContext): Promise<OperationResult> {
    const config = await loadConfig();
    const profile = config.profiles[name];
    if (!profile) {
      throw new LabsyncError(`Unknown profile: ${name}`);
    }
    switch (profile.action) {
      case "doctor":
        return this.doctor(profile.project, profile.target ?? undefined, execution);
      case "prepare":
        return this.prepare(profile.project, profile.target ?? undefined, execution);
      case "status":
        return this.status(profile.project, profile.target ?? undefined, execution);
      case "smoke":
        return this.smoke(profile.project, profile.target ?? undefined, profile.args, execution);
      case "run":
        if (profile.args.length === 0) {
          throw new LabsyncError(`Profile ${name} requires a command name in args[0].`);
        }
        return this.runNamed(profile.project, profile.target ?? undefined, profile.args[0], profile.args.slice(1), execution);
      case "shell":
        return this.shell(profile.project, profile.target ?? undefined, execution);
      case "attach":
      case "session":
        return this.attach(profile.project, profile.target ?? undefined, execution);
      case "codexOpen":
        return this.codexOpen(profile.project, profile.target ?? undefined, execution);
      case "codexRun":
        return this.codexRun(profile.project, profile.target ?? undefined, profile.args.join(" "), execution);
      default:
        throw new LabsyncError(`Unsupported profile action: ${String(profile.action)}`);
    }
  }
}
