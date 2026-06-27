import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {afterEach, describe, expect, it} from "vitest";

import {isAllowedTelegramRequest, renderTelegramHelp, resolveProjectTarget, resolveTelegramDefaults, startTelegramDaemon, stopTelegramDaemon, telegramStatus} from "../src/telegram.js";
import {resolveTelegramWorkerEntry} from "../src/telegram-daemon.js";
import {loadConversation, rememberConversationSelection} from "../src/storage.js";

describe("telegram authorization", () => {
  let tempRoot = "";

  afterEach(async () => {
    delete process.env.LABSYNC_HOME;
    delete process.env.TELEGRAM_BOT_TOKEN;
    if (tempRoot) {
      await fs.rm(tempRoot, {recursive: true, force: true});
      tempRoot = "";
    }
  });

  it("allows whitelisted users", () => {
    expect(isAllowedTelegramRequest({
      from: {id: 100},
      chat: {id: 999}
    } as never, [100], [])).toBe(true);
  });

  it("allows whitelisted chats", () => {
    expect(isAllowedTelegramRequest({
      from: {id: 200},
      chat: {id: 999}
    } as never, [], [999])).toBe(true);
  });

  it("rejects non-whitelisted requests", () => {
    expect(isAllowedTelegramRequest({
      from: {id: 200},
      chat: {id: 999}
    } as never, [100], [111])).toBe(false);
  });

  it("fails fast when telegram token is missing", async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "labsync-telegram-"));
    process.env.LABSYNC_HOME = tempRoot;
    await fs.writeFile(path.join(tempRoot, "config.json"), JSON.stringify({
      hosts: {},
      projects: {},
      ui: {language: "auto", theme: "dark", showTimestamps: true},
      startup: {rememberLastProject: true, rememberLastTarget: true, defaultProject: null, defaultHost: null},
      behavior: {commandHistorySize: 50, confirmBeforeShell: true, confirmBeforeAttach: false},
      profiles: {},
      telegram: {enabled: false, mode: "polling", botTokenEnv: "TELEGRAM_BOT_TOKEN", allowedUserIds: [], allowedChatIds: []}
    }), "utf8");
    await expect(startTelegramDaemon()).rejects.toThrow(/TELEGRAM_BOT_TOKEN/i);
  });

  it("treats stale telegram pid as stopped", async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "labsync-telegram-"));
    process.env.LABSYNC_HOME = tempRoot;
    await fs.writeFile(path.join(tempRoot, "telegram.pid"), "999999\n", "utf8");
    await expect(telegramStatus()).resolves.toBe("telegram stopped");
  });

  it("resolves the dedicated telegram worker entry", () => {
    expect(path.basename(resolveTelegramWorkerEntry())).toBe("telegram-worker.js");
  });

  it("treats repeated stop requests as idempotent", async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "labsync-telegram-"));
    process.env.LABSYNC_HOME = tempRoot;
    await expect(stopTelegramDaemon()).resolves.toBeUndefined();
  });

  it("renders telegram help for both locales with the default project", () => {
    const ko = renderTelegramHelp("ko", "demo");
    const en = renderTelegramHelp("en", "demo");
    expect(ko).toContain("/projects");
    expect(ko).toContain("기본 프로젝트");
    expect(en).toContain("/projects");
    expect(en).toContain("default project");
  });

  it("clears stale target when only the project changes", async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "labsync-telegram-"));
    process.env.LABSYNC_HOME = tempRoot;

    await rememberConversationSelection("telegram:42", {project: "alpha", target: "gpu-a"});
    await rememberConversationSelection("telegram:42", {project: "beta"});

    const conversation = await loadConversation("telegram:42");
    expect(conversation?.lastProject).toBe("beta");
    expect(conversation?.lastTarget).toBeNull();
  });

  it("prefers chat-scoped defaults over global startup defaults", async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "labsync-telegram-"));
    process.env.LABSYNC_HOME = tempRoot;

    await rememberConversationSelection("telegram:100", {project: "demo", target: "gpu"});

    await expect(resolveTelegramDefaults("telegram:100", {project: "fallback", target: null})).resolves.toEqual({
      project: "demo",
      target: "gpu"
    });
  });

  it("keeps the first run argument as a command when target is omitted", async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "labsync-telegram-"));
    process.env.LABSYNC_HOME = tempRoot;
    await rememberConversationSelection("telegram:7", {project: "demo", target: "gpu"});

    const service = {
      async listProjects() {
        return [{name: "demo"}];
      },
      async listTargets(project: string) {
        return project === "demo" ? [{name: "gpu"}] : [];
      }
    };

    await expect(resolveProjectTarget(service as never, "telegram:7", ["demo", "train", "--fast"], {
      project: null,
      target: null
    })).resolves.toEqual({
      project: "demo",
      target: "gpu",
      rest: ["train", "--fast"]
    });
  });

  it("does not reuse a stale target when the project token changes", async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "labsync-telegram-"));
    process.env.LABSYNC_HOME = tempRoot;
    await rememberConversationSelection("telegram:8", {project: "alpha", target: "gpu-a"});

    const service = {
      async listProjects() {
        return [{name: "alpha"}, {name: "beta"}];
      },
      async listTargets(project: string) {
        return project === "alpha" ? [{name: "gpu-a"}] : [{name: "gpu-b"}];
      }
    };

    await expect(resolveProjectTarget(service as never, "telegram:8", ["beta"], {
      project: null,
      target: null
    })).resolves.toEqual({
      project: "beta",
      target: undefined,
      rest: []
    });
  });
});
