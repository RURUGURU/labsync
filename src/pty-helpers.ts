import path from "node:path";
import process from "node:process";

import {execa} from "execa";

export async function resolvePtyBinary(command: string): Promise<string> {
  if (path.isAbsolute(command) || process.platform !== "win32") {
    return command;
  }
  const located = await execa("where", [command], {reject: false});
  return located.stdout.split(/\r?\n/).map((item) => item.trim()).find(Boolean) ?? command;
}

export type PasswordPromptWatcher = {
  feed(chunk: string): string | null;
};

export function createPasswordPromptWatcher(password: string): PasswordPromptWatcher {
  let buffer = "";
  let fired = false;
  return {
    feed(chunk: string): string | null {
      if (fired) {
        return null;
      }
      buffer += chunk;
      if (/password:/i.test(buffer)) {
        fired = true;
        return `${password}\r\n`;
      }
      return null;
    }
  };
}
