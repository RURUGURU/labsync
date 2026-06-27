import {parseAuthMode} from "./command-builders.js";
import {createService} from "./runtime.js";
import {LabsyncError} from "./storage.js";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new LabsyncError(`Missing required environment variable: ${name}`);
  }
  return value;
}

async function main(): Promise<void> {
  const project = requireEnv("LABSYNC_REMOTE_PROJECT");
  const target = requireEnv("LABSYNC_REMOTE_TARGET");
  const authMode = parseAuthMode(process.env.LABSYNC_REMOTE_AUTH ?? "password");
  const password = process.env.LABSYNC_REMOTE_PASSWORD ?? process.env.REMOTE_PASSWORD;
  await createService().remoteShell(project, target, {
    authMode,
    password,
    logger: () => undefined
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
