export function asBooleanStrict(value: string | undefined): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (["true", "1", "yes", "on"].includes(value.toLowerCase())) {
    return true;
  }
  if (["false", "0", "no", "off"].includes(value.toLowerCase())) {
    return false;
  }
  throw new Error(`Invalid boolean value: ${value}`);
}

export function asBooleanLenient(value: string): boolean {
  return ["true", "1", "yes", "on"].includes(value.toLowerCase());
}

export function asNullableStrict(value: string | undefined): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === "-" || value.toLowerCase() === "null" || value.toLowerCase() === "clear") {
    return null;
  }
  return value;
}

export function asNullableLenient(value: string): string | null {
  if (!value.trim() || value === "-" || value.toLowerCase() === "clear" || value.toLowerCase() === "null") return null;
  return value;
}

export function parseNumberList(value: string): number[] {
  return value.split(",").map((item) => item.trim()).filter(Boolean).map((item) => Number.parseInt(item, 10)).filter(Number.isFinite);
}
