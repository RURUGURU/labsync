import process from "node:process";

import {cmdQuote, resolveLocalShellArgs, shellQuote, buildWindowsTmuxArgs} from "./command-builders.js";
import {ensureBinary, ensureSuccess, type Logger, type ProcessRunner} from "./process-runner.js";
import {LabsyncError} from "./storage.js";

export class TmuxManager {
  constructor(
    private readonly runner: ProcessRunner,
    private readonly logger: Logger
  ) {}

  async ensureBinary(): Promise<string> {
    return ensureBinary("tmux", this.runner);
  }

  async hasSession(name: string): Promise<boolean> {
    const tmux = await this.ensureBinary();
    const result = await this.runner.run(tmux, ["has-session", "-t", name], {captureOutput: true});
    return result.exitCode === 0;
  }

  async listSessions(prefix = "labsync-"): Promise<string[]> {
    const tmux = await this.ensureBinary();
    const result = await this.runner.run(tmux, ["list-sessions", "-F", "#{session_name}"], {captureOutput: true});
    if (result.exitCode !== 0) {
      return [];
    }
    return result.stdout
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter((item) => item.startsWith(prefix));
  }

  async listWindows(session: string): Promise<string[]> {
    const tmux = await this.ensureBinary();
    const result = await this.runner.run(tmux, ["list-windows", "-t", session, "-F", "#{window_name}"], {captureOutput: true});
    if (result.exitCode !== 0) {
      return [];
    }
    return result.stdout.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
  }

  async ensureSession(session: string, cwd: string): Promise<void> {
    const tmux = await this.ensureBinary();
    if (await this.hasSession(session)) {
      return;
    }
    const args = ["new-session", "-d", "-s", session, "-n", "local"];
    const localShell = resolveLocalShellArgs();
    if (localShell) {
      args.push(...localShell);
    } else {
      args.push("-c", cwd);
    }
    const result = await this.runner.run(tmux, args, {captureOutput: true});
    await ensureSuccess(result, `Failed to create tmux session ${session}`);
    if (!(await this.hasSession(session))) {
      throw new LabsyncError(`Failed to create tmux session ${session}`);
    }
  }

  async ensureWindow(session: string, windowName: string, command: string, cwd?: string, env?: Record<string, string>): Promise<void> {
    const windows = await this.listWindows(session);
    if (windows.includes(windowName)) {
      return;
    }
    await this.spawnWindow(session, windowName, command, cwd, env);
  }

  async runInWindow(session: string, windowName: string, command: string, cwd?: string): Promise<void> {
    const tmux = await this.ensureBinary();
    const windows = await this.listWindows(session);
    if (!windows.includes(windowName)) {
      await this.spawnWindow(session, windowName, command, cwd);
      return;
    }
    await this.runner.run(tmux, ["send-keys", "-t", `${session}:${windowName}`, "C-c"], {captureOutput: true});
    const fullCommand = process.platform === "win32"
      ? (cwd ? `cd /d ${cmdQuote(cwd)} && ${command}` : command)
      : (cwd ? `cd ${shellQuote(cwd)} && ${command}` : command);
    const result = await this.runner.run(tmux, ["send-keys", "-t", `${session}:${windowName}`, fullCommand, "Enter"], {captureOutput: true});
    await ensureSuccess(result, `Failed to run command in tmux window ${session}:${windowName}`);
  }

  async selectWindow(session: string, windowName: string): Promise<void> {
    const tmux = await this.ensureBinary();
    await this.runner.run(tmux, ["select-window", "-t", `${session}:${windowName}`], {captureOutput: true});
  }

  async attach(session: string): Promise<number> {
    const tmux = await this.ensureBinary();
    const args = process.env.TMUX ? ["switch-client", "-t", session] : ["attach-session", "-t", session];
    return this.runner.runInteractive(tmux, args);
  }

  private async spawnWindow(session: string, windowName: string, command: string, cwd?: string, env?: Record<string, string>): Promise<void> {
    const tmux = await this.ensureBinary();
    try {
      for (const [key, value] of Object.entries(env ?? {})) {
        await this.runner.run(tmux, ["set-environment", "-t", session, key, value], {captureOutput: true});
      }
      const args = ["new-window", "-t", session, "-n", windowName];
      if (cwd && process.platform !== "win32") {
        args.push("-c", cwd);
      }
      if (process.platform === "win32") {
        args.push(...buildWindowsTmuxArgs(command, cwd));
      } else {
        args.push(command);
      }
      const result = await this.runner.run(tmux, args, {captureOutput: true});
      await ensureSuccess(result, `Failed to create tmux window ${session}:${windowName}`);
      const windows = await this.listWindows(session);
      if (!windows.includes(windowName)) {
        throw new LabsyncError(`Failed to create tmux window ${session}:${windowName}`);
      }
    } finally {
      for (const key of Object.keys(env ?? {})) {
        await this.runner.run(tmux, ["set-environment", "-t", session, "-u", key], {captureOutput: true});
      }
    }
  }
}
