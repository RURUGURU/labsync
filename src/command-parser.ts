export type ComposerParseResult =
  | {mode: "empty"}
  | {mode: "hint"; text: string}
  | {mode: "command"; raw: string; commandText: string; parts: string[]};

function tokenize(value: string): string[] {
  return value.match(/(?:[^\s"]+|"[^"]*")+/g)?.map((item) => item.replace(/^"|"$/g, "")) ?? [];
}

export function parseComposerInput(raw: string): ComposerParseResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {mode: "empty"};
  }
  if (trimmed.startsWith("/") || trimmed.startsWith(":")) {
    const commandText = trimmed.slice(1).trim();
    if (!commandText) {
      return {mode: "empty"};
    }
    return {
      mode: "command",
      raw: trimmed,
      commandText,
      parts: tokenize(commandText)
    };
  }
  return {
    mode: "hint",
    text: trimmed
  };
}

export function parsePatchArgs(parts: string[]): Record<string, string> {
  const patch: Record<string, string> = {};
  for (const part of parts) {
    const index = part.indexOf("=");
    if (index <= 0) {
      throw new Error(`Invalid patch argument: ${part}. Use key=value.`);
    }
    patch[part.slice(0, index)] = part.slice(index + 1);
  }
  return patch;
}
