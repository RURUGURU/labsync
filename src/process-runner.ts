import process from "node:process";

import {execa} from "execa";
import pty from "node-pty";

import {resolveModuleSibling} from "./module-paths.js";
import {createPasswordPromptWatcher, resolvePtyBinary} from "./pty-helpers.js";
import {LabsyncError} from "./storage.js";

export type Logger = (message: string) => void;

export type CommandResult = {
  stdout: string;
  stderr: string;
  exitCode: number;
};

export type CommandOptions = {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  reject?: boolean;
  captureOutput?: boolean;
  stdin?: string;
};

export interface ProcessRunner {
  run(command: string, args: string[], options?: CommandOptions): Promise<CommandResult>;
  runInteractive(command: string, args: string[], options?: CommandOptions): Promise<number>;
  runWithPassword(command: string, args: string[], password: string, logger: Logger, options?: CommandOptions): Promise<CommandResult>;
  runInteractiveWithPassword(command: string, args: string[], password: string, logger: Logger, options?: CommandOptions): Promise<number>;
}

const PTY_HELPER_ENTRY = resolveModuleSibling(import.meta.url, "pty-command.js");

export class ExecaRunner implements ProcessRunner {
  async run(command: string, args: string[], options: CommandOptions = {}): Promise<CommandResult> {
    const result = await execa(command, args, {
      cwd: options.cwd,
      env: options.env,
      input: options.stdin,
      reject: options.reject ?? false,
      stdout: options.captureOutput === false ? "inherit" : "pipe",
      stderr: options.captureOutput === false ? "inherit" : "pipe"
    });
    return {
      stdout: result.stdout ?? "",
      stderr: result.stderr ?? "",
      exitCode: result.exitCode ?? 0
    };
  }

  async runInteractive(command: string, args: string[], options: CommandOptions = {}): Promise<number> {
    const result = await execa(command, args, {
      cwd: options.cwd,
      env: options.env,
      reject: false,
      stdio: "inherit"
    });
    return result.exitCode ?? 0;
  }

  async runWithPassword(command: string, args: string[], password: string, logger: Logger, options: CommandOptions = {}): Promise<CommandResult> {
    const helper = await execa(process.execPath, [PTY_HELPER_ENTRY], {
      cwd: options.cwd ?? process.cwd(),
      env: {
        ...process.env,
        ...(options.env ?? {}),
        LABSYNC_PTY_COMMAND: command,
        LABSYNC_PTY_ARGS: JSON.stringify(args),
        LABSYNC_PTY_PASSWORD: password,
        LABSYNC_PTY_CWD: options.cwd ?? process.cwd()
      },
      reject: false
    });
    if (helper.stderr) {
      logger(helper.stderr);
    }
    if (helper.exitCode !== 0) {
      return {
        stdout: helper.stdout ?? "",
        stderr: helper.stderr ?? "",
        exitCode: helper.exitCode ?? 1
      };
    }
    let parsed: CommandResult;
    try {
      parsed = JSON.parse(helper.stdout) as CommandResult;
    } catch {
      throw new LabsyncError(
        `Failed to parse password-helper output (exit ${helper.exitCode}): ${(helper.stdout ?? "").slice(0, 200)}`
      );
    }
    if (parsed.stdout) {
      logger(parsed.stdout);
    }
    return parsed;
  }

  async runInteractiveWithPassword(command: string, args: string[], password: string, logger: Logger, options: CommandOptions = {}): Promise<number> {
    const ptyCommand = await resolvePtyBinary(command);
    return new Promise((resolve, reject) => {
      try {
        const shell = pty.spawn(ptyCommand, args, {
          cwd: options.cwd ?? process.cwd(),
          env: {...process.env, ...(options.env ?? {})},
          cols: process.stdout.columns || 120,
          rows: process.stdout.rows || 30
        });
        const passwordWatcher = createPasswordPromptWatcher(password);
        const onData = (chunk: string) => {
          process.stdout.write(chunk);
          logger(chunk);
          const reply = passwordWatcher.feed(chunk);
          if (reply !== null) {
            shell.write(reply);
          }
        };
        shell.onData(onData);
        const stdin = process.stdin;
        const handleInput = (buffer: Buffer) => {
          shell.write(buffer.toString("utf8"));
        };
        stdin.setRawMode?.(true);
        stdin.resume();
        stdin.on("data", handleInput);
        shell.onExit(({exitCode}) => {
          stdin.off("data", handleInput);
          stdin.setRawMode?.(false);
          resolve(exitCode);
        });
      } catch (error) {
        reject(error);
      }
    });
  }
}

export async function findBinary(name: string, runner: ProcessRunner = new ExecaRunner()): Promise<string | null> {
  const locator = process.platform === "win32" ? "where" : "which";
  const result = await runner.run(locator, [name], {captureOutput: true});
  if (result.exitCode !== 0) {
    return null;
  }
  return result.stdout.split(/\r?\n/).map((item) => item.trim()).find(Boolean) ?? null;
}

export async function ensureBinary(name: string, runner: ProcessRunner = new ExecaRunner()): Promise<string> {
  const located = await findBinary(name, runner);
  if (!located) {
    throw new LabsyncError(`Required binary is missing from PATH: ${name}`);
  }
  return located;
}

export async function ensureSuccess(result: CommandResult, message: string): Promise<void> {
  if (result.exitCode !== 0) {
    throw new LabsyncError(message);
  }
}
