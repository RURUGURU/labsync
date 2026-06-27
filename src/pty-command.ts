import process from "node:process";

import pty from "node-pty";

import {createPasswordPromptWatcher, resolvePtyBinary} from "./pty-helpers.js";

async function main(): Promise<void> {
  const rawCommand = process.env.LABSYNC_PTY_COMMAND;
  const rawArgs = process.env.LABSYNC_PTY_ARGS;
  const password = process.env.LABSYNC_PTY_PASSWORD;
  const cwd = process.env.LABSYNC_PTY_CWD || process.cwd();
  if (!rawCommand || !rawArgs || !password) {
    throw new Error("LABSYNC_PTY_COMMAND, LABSYNC_PTY_ARGS, and LABSYNC_PTY_PASSWORD are required.");
  }
  const command = await resolvePtyBinary(rawCommand);
  const args = JSON.parse(rawArgs) as string[];
  const shell = pty.spawn(command, args, {
    cwd,
    env: process.env,
    cols: 120,
    rows: 30
  });
  let stdout = "";
  const passwordWatcher = createPasswordPromptWatcher(password);
  shell.onData((chunk) => {
    stdout += chunk;
    const reply = passwordWatcher.feed(chunk);
    if (reply !== null) {
      shell.write(reply);
    }
  });
  shell.onExit(({exitCode}) => {
    process.stdout.write(JSON.stringify({stdout, stderr: "", exitCode}));
    process.exit(0);
  });
}

main().catch((error) => {
  process.stderr.write(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
