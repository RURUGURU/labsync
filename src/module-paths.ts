import path from "node:path";
import {fileURLToPath} from "node:url";

export function resolveModuleSibling(metaUrl: string, name: string): string {
  return path.join(path.dirname(fileURLToPath(metaUrl)), name);
}
