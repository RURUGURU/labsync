import {type Logger} from "./process-runner.js";
import type {
  AppConfig,
  AuthMode,
  HostConfig,
  ProjectManifest,
  TargetConfig
} from "./schemas.js";

export type ExecutionContext = {
  authMode: AuthMode;
  password?: string;
  logger?: Logger;
  nonInteractive?: boolean;
};

export type HostSummary = HostConfig & {name: string};
export type ProjectSummary = {name: string; path: string; defaultTarget: string | null; manifestExists: boolean};
export type ResolvedTargetConfig = Omit<TargetConfig, "host"> & {host: HostConfig};
export type TargetSummary = ResolvedTargetConfig & {name: string};

export type ContextBundle = {
  config: AppConfig;
  projectName: string;
  projectPath: string;
  manifest: ProjectManifest;
  targetName: string;
  target: ResolvedTargetConfig;
};

export type AuthContext = {
  selectedAuth: "key" | "password";
  password: string | null;
  passwordSource: "env" | "memory" | "none";
  keyAvailable: boolean;
};
