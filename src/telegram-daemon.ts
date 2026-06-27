import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import {spawn} from "node:child_process";

import {resolveModuleSibling} from "./module-paths.js";
import {LabsyncError, loadConfig, resolveTelegramPidPath} from "./storage.js";

export function resolveTelegramWorkerEntry(): string {
  return resolveModuleSibling(import.meta.url, "telegram-worker.js");
}

export async function startTelegramDaemon(): Promise<void> {
  const config = await loadConfig();
  const token = process.env[config.telegram.botTokenEnv];
  if (!token) {
    throw new LabsyncError(`Telegram bot token is missing in env ${config.telegram.botTokenEnv}`);
  }
  if ((await telegramStatus()).startsWith("telegram running pid=")) {
    return;
  }
  const pidPath = resolveTelegramPidPath();
  await fs.mkdir(path.dirname(pidPath), {recursive: true});
  const child = spawn(process.execPath, [resolveTelegramWorkerEntry()], {
    detached: true,
    stdio: "ignore",
    env: process.env
  });
  child.unref();
  await fs.writeFile(pidPath, `${child.pid}\n`, "utf8");
}

export async function stopTelegramDaemon(): Promise<void> {
  const pidPath = resolveTelegramPidPath();
  let raw = "";
  try {
    raw = await fs.readFile(pidPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return;
    }
    throw error;
  }
  const pid = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(pid)) {
    await fs.rm(pidPath, {force: true});
    return;
  }
  try {
    process.kill(pid);
  } catch {
    // The worker may have already exited; treat stop as idempotent.
  }
  await fs.rm(pidPath, {force: true});
}

export async function telegramStatus(): Promise<string> {
  const pidPath = resolveTelegramPidPath();
  try {
    const raw = await fs.readFile(pidPath, "utf8");
    const pid = Number.parseInt(raw.trim(), 10);
    if (!Number.isFinite(pid)) {
      await fs.rm(pidPath, {force: true});
      return "telegram stopped";
    }
    try {
      process.kill(pid, 0);
      return `telegram running pid=${pid}`;
    } catch {
      await fs.rm(pidPath, {force: true});
      return "telegram stopped";
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return "telegram stopped";
    }
    throw error;
  }
}
