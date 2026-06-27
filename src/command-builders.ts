import process from "node:process";

import {resolveModuleSibling} from "./module-paths.js";
import {authModeSchema, type AuthMode, type HostConfig} from "./schemas.js";
import type {ResolvedTargetConfig} from "./ops.js";

const REMOTE_SHELL_WORKER_ENTRY = resolveModuleSibling(import.meta.url, "remote-shell-worker.js");

export function sanitizeName(value: string): string {
  const sanitized = value.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return sanitized || "labsync";
}

export function omitUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, fieldValue]) => fieldValue !== undefined)
  ) as Partial<T>;
}

export function shellQuote(value: string): string {
  if (value.length === 0) {
    return "''";
  }
  if (/^[A-Za-z0-9_./:@=-]+$/.test(value)) {
    return value;
  }
  return `'${value.replace(/'/g, `'\"'\"'`)}'`;
}

export function shellJoin(parts: string[]): string {
  return parts.map((part) => shellQuote(part)).join(" ");
}

export function cmdQuote(value: string): string {
  if (value.length === 0) {
    return "\"\"";
  }
  if (/^[A-Za-z0-9_./:@=\\-]+$/.test(value)) {
    return value;
  }
  return `"${value.replace(/"/g, "\"\"")}"`;
}

export function localCommandJoin(parts: string[]): string {
  if (process.platform === "win32") {
    return parts.map((part) => cmdQuote(part)).join(" ");
  }
  return shellJoin(parts);
}

export function buildTmuxSessionName(project: string, target: string): string {
  return sanitizeName(`labsync-${project}-${target}`);
}

export function buildSshArgs(host: HostConfig, options: {
  batchMode?: boolean;
  preserveForwardings?: boolean;
  forceTty?: boolean;
} = {}): string[] {
  const args = ["-o", "StrictHostKeyChecking=accept-new"];
  if (host.clearAllForwardingsForNonInteractive && !options.preserveForwardings) {
    args.push("-o", "ClearAllForwardings=yes");
  }
  if (options.batchMode) {
    args.push("-o", "BatchMode=yes");
  }
  if (options.forceTty) {
    args.push("-t");
  }
  args.push(host.sshAlias);
  return args;
}

export function buildRemoteBashScript(script: string): string[] {
  return [shellJoin(["bash", "-lc", script])];
}

export function buildTarCreateArgs(sourceDir: string, archivePath: string, exclude: string[]): string[] {
  const args = ["-czf", archivePath];
  for (const pattern of exclude) {
    args.push("--exclude", pattern);
  }
  args.push("-C", sourceDir, ".");
  return args;
}

export function buildScpUploadArgs(localArchive: string, host: HostConfig, remoteArchive: string): string[] {
  return [localArchive, `${host.sshAlias}:${remoteArchive}`];
}

export function buildScpDownloadArgs(host: HostConfig, remoteArchive: string, localArchive: string): string[] {
  return [`${host.sshAlias}:${remoteArchive}`, localArchive];
}

export function expandRemotePath(remotePath: string): string {
  if (remotePath === "~") {
    return "$HOME";
  }
  if (remotePath.startsWith("~/")) {
    return `$HOME/${remotePath.slice(2)}`;
  }
  return remotePath;
}

export function quoteRemotePath(remotePath: string): string {
  const expanded = expandRemotePath(remotePath);
  if (expanded === "$HOME" || expanded.startsWith("$HOME/")) {
    return `"${expanded}"`;
  }
  return shellQuote(expanded);
}

export function buildRemoteWindowShellCommand(target: ResolvedTargetConfig): string {
  const script = `cd ${quoteRemotePath(target.remotePath)} && exec bash -l`;
  return localCommandJoin(["ssh", ...buildSshArgs(target.host, {forceTty: true, preserveForwardings: true}), script]);
}

export function buildCodexOpenCommand(projectPath: string): string {
  return localCommandJoin(["codex", "-C", projectPath, "--no-alt-screen"]);
}

export function buildCodexRunCommand(projectPath: string, prompt: string): string {
  return localCommandJoin(["codex", "exec", "-C", projectPath, "--skip-git-repo-check", prompt]);
}

export function resolveLocalShellArgs(): string[] | null {
  if (process.platform !== "win32") {
    return null;
  }
  return ["cmd.exe", "/k"];
}

export function buildWindowsTmuxArgs(command: string, cwd?: string): string[] {
  const steps: string[] = [];
  if (cwd) {
    steps.push(`cd /d ${cmdQuote(cwd)}`);
  }
  steps.push(command);
  return ["cmd.exe", "/k", steps.join(" && ")];
}

export function buildInternalRemoteShellCommand(): string {
  return localCommandJoin([process.execPath, REMOTE_SHELL_WORKER_ENTRY]);
}

export function remoteParent(remotePath: string): string {
  const normalized = remotePath.replace(/\/+$/, "");
  if (!normalized || normalized === "~") {
    return "~";
  }
  const index = normalized.lastIndexOf("/");
  if (index < 0) {
    return "~";
  }
  return normalized.slice(0, index) || "~";
}

export function parseSummaryOutput(output: string): Record<string, string> {
  const summary: Record<string, string> = {};
  for (const line of output.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)) {
    const index = line.indexOf("=");
    if (index <= 0) {
      continue;
    }
    summary[line.slice(0, index)] = line.slice(index + 1);
  }
  return summary;
}

export function parseAuthMode(value: string): AuthMode {
  return authModeSchema.parse(value);
}
