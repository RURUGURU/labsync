#!/usr/bin/env node
import {spawnSync} from "node:child_process";
import {render} from "ink";

import {LabsyncError, loadConfig} from "./storage.js";
import {createService} from "./runtime.js";
import {launchTui} from "./tui.js";

async function runWithErrors(operation: () => Promise<void>): Promise<void> {
  try {
    await operation();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new LabsyncError(message);
  }
}

function ensureWindowsUtf8Console(): void {
  if (process.platform !== "win32") {
    return;
  }
  if (process.env.LABSYNC_UTF8_CONSOLE === "1") {
    return;
  }
  spawnSync("chcp.com", ["65001"], {
    stdio: "ignore",
    windowsHide: true
  });
  process.env.LABSYNC_UTF8_CONSOLE = "1";
}

async function main(): Promise<void> {
  ensureWindowsUtf8Console();
  const config = await loadConfig();
  const app = render(launchTui(createService(), config.startup.defaultProject ?? undefined));
  await app.waitUntilExit();
}

runWithErrors(async () => {
  await main();
}).catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = error instanceof LabsyncError ? 2 : 1;
});
