import {actionLabel, fieldLabel, formatTimestamp, normalizeDisplayValue, t, type AppLocale} from "./i18n.js";

export type OperationResult = {
  actionId: string;
  status: "success" | "error";
  title: string;
  project: string | null;
  target: string | null;
  host: string | null;
  summary: Record<string, string>;
  logs: string[];
  jobId: string | null;
  sessionName: string | null;
  artifacts: string[];
  nextSteps: string[];
  errorCode: string | null;
  startedAt: string;
  endedAt: string;
};

export function createOperationResult(actionId: string, title: string, patch: Partial<OperationResult> = {}): OperationResult {
  const now = new Date().toISOString();
  return {
    actionId,
    title,
    status: "success",
    project: null,
    target: null,
    host: null,
    summary: {},
    logs: [],
    jobId: null,
    sessionName: null,
    artifacts: [],
    nextSteps: [],
    errorCode: null,
    startedAt: now,
    endedAt: now,
    ...patch
  };
}

type FormatOptions = {
  locale?: AppLocale;
  includeLogs?: boolean;
  logLimit?: number;
  showTimestamps?: boolean;
};

function summaryLines(locale: AppLocale, summary: Record<string, string>): string[] {
  return Object.entries(summary).map(([key, value]) => `- ${fieldLabel(locale, key)}: ${normalizeDisplayValue(locale, value)}`);
}

function jobMeta(locale: AppLocale, result: OperationResult, showTimestamps: boolean): string[] {
  const lines: string[] = [];
  const meta = [
    result.project ? `${t(locale, "label.project")}: ${result.project}` : null,
    result.target ? `${t(locale, "label.target")}: ${result.target}` : null,
    result.host ? `${t(locale, "label.host")}: ${result.host}` : null,
    result.jobId ? `${t(locale, "label.jobId")}: ${result.jobId}` : null,
    result.sessionName ? `${t(locale, "label.session")}: ${result.sessionName}` : null
  ].filter(Boolean) as string[];

  if (meta.length > 0) {
    lines.push(meta.join(" | "));
  }
  if (showTimestamps) {
    lines.push(`${t(locale, "label.startedAt")}: ${formatTimestamp(locale, result.startedAt)} | ${t(locale, "label.endedAt")}: ${formatTimestamp(locale, result.endedAt)}`);
  }
  return lines;
}

export function formatOperationResult(result: OperationResult, options: FormatOptions = {}): string {
  const locale = options.locale ?? "en";
  const lines = [
    `[${t(locale, result.status === "success" ? "status.success" : "status.error")}] ${actionLabel(locale, result.actionId)}`
  ];

  const meta = jobMeta(locale, result, options.showTimestamps ?? false);
  if (meta.length > 0) {
    lines.push(...meta);
  }

  if (Object.keys(result.summary).length > 0) {
    lines.push("");
    lines.push(`${t(locale, "label.summary")}`);
    lines.push(...summaryLines(locale, result.summary));
  }

  if (result.artifacts.length > 0) {
    lines.push("");
    lines.push(`${t(locale, "label.artifacts")}`);
    lines.push(...result.artifacts.map((artifact) => `- ${artifact}`));
  }

  if (result.nextSteps.length > 0) {
    lines.push("");
    lines.push(`${t(locale, "label.nextSteps")}`);
    lines.push(...result.nextSteps.map((step) => `- ${step}`));
  }

  if (options.includeLogs && result.logs.length > 0) {
    const limit = options.logLimit ?? 10;
    const shown = result.logs.slice(-limit);
    lines.push("");
    lines.push(`${t(locale, "label.rawLogs")}`);
    lines.push(...shown.map((line) => `> ${line}`));
  }

  return lines.join("\n");
}
