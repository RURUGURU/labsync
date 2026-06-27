import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {afterEach, describe, expect, it} from "vitest";

import {handleConversationInput} from "../src/conversation.js";
import {loadConversation, saveConversation} from "../src/storage.js";

describe("conversation flow", () => {
  let tempRoot = "";

  afterEach(async () => {
    delete process.env.LABSYNC_HOME;
    if (tempRoot) {
      await fs.rm(tempRoot, {recursive: true, force: true});
      tempRoot = "";
    }
  });

  it("fills missing project and target with follow-up questions", () => {
    const env = {
      scope: "tui" as const,
      locale: "ko" as const,
      currentProject: null,
      currentTarget: null,
      defaultProject: "cnn-smoke-example",
      defaultTarget: "gpu",
      projects: ["cnn-smoke-example"],
      targets: ["gpu"],
      targetsByProject: {"cnn-smoke-example": ["gpu"]}
    };

    const first = handleConversationInput("상태 확인해줘", null, env);
    expect(first.kind).toBe("message");
    expect(first.message).toContain("cnn-smoke-example");

    const second = handleConversationInput("응", first.state, env);
    expect(second.kind).toBe("message");
    expect(second.message).toContain("gpu");

    const third = handleConversationInput("응", second.state, env);
    expect(third.kind).toBe("action");
    if (third.kind === "action") {
      expect(third.actionId).toBe("status");
      expect(third.args).toMatchObject({project: "cnn-smoke-example", target: "gpu"});
    }
  });

  it("parses operational and telegram intents from plain text", () => {
    const env = {
      scope: "tui" as const,
      locale: "en" as const,
      currentProject: "demo",
      currentTarget: "gpu",
      defaultProject: "demo",
      defaultTarget: "gpu",
      projects: ["demo"],
      targets: ["gpu"],
      targetsByProject: {demo: ["gpu"]}
    };

    const preparePrompt = handleConversationInput("prepare 돌려줘", null, env);
    expect(preparePrompt.kind).toBe("message");
    const prepareTarget = handleConversationInput("yes", preparePrompt.state, env);
    expect(prepareTarget.kind).toBe("message");
    const prepare = handleConversationInput("yes", prepareTarget.state, env);
    expect(prepare.kind).toBe("action");
    if (prepare.kind === "action") {
      expect(prepare.actionId).toBe("prepare");
      expect(prepare.args).toMatchObject({project: "demo", target: "gpu"});
    }

    const telegram = handleConversationInput("텔레그램 켜줘", null, env);
    expect(telegram.kind).toBe("action");
    if (telegram.kind === "action") {
      expect(telegram.actionId).toBe("telegramDaemonStart");
    }
  });

  it("resolves cross-project targets during follow-up", () => {
    const env = {
      scope: "tui" as const,
      locale: "ko" as const,
      currentProject: "alpha",
      currentTarget: "gpu-a",
      defaultProject: "alpha",
      defaultTarget: "gpu-a",
      projects: ["alpha", "beta"],
      targets: ["gpu-a"],
      targetsByProject: {alpha: ["gpu-a"], beta: ["gpu-b"]}
    };

    const first = handleConversationInput("beta 상태 확인해줘", null, env);
    expect(first.kind).toBe("message");
    expect(first.message).toContain("gpu-b");

    const second = handleConversationInput("응", first.state, env);
    expect(second.kind).toBe("action");
    if (second.kind === "action") {
      expect(second.actionId).toBe("status");
      expect(second.args).toMatchObject({project: "beta", target: "gpu-b"});
    }
  });

  it("passes the requested project to target list queries", () => {
    const env = {
      scope: "tui" as const,
      locale: "en" as const,
      currentProject: "alpha",
      currentTarget: "gpu-a",
      defaultProject: "alpha",
      defaultTarget: "gpu-a",
      projects: ["alpha", "beta"],
      targets: ["gpu-a"],
      targetsByProject: {alpha: ["gpu-a"], beta: ["gpu-b"]}
    };

    const resolution = handleConversationInput("target list beta", null, env);
    expect(resolution.kind).toBe("action");
    if (resolution.kind === "action") {
      expect(resolution.actionId).toBe("targetList");
      expect(resolution.args).toMatchObject({project: "beta"});
      expect(resolution.selection).toMatchObject({project: "beta", target: null});
    }
  });

  it("rejects invalid cross-project target selections and falls back to the active project target", () => {
    const env = {
      scope: "tui" as const,
      locale: "ko" as const,
      currentProject: "alpha",
      currentTarget: "gpu-a",
      defaultProject: "alpha",
      defaultTarget: "gpu-a",
      projects: ["alpha", "beta"],
      targets: ["gpu-a"],
      targetsByProject: {alpha: ["gpu-a"], beta: ["gpu-b"]}
    };

    const first = handleConversationInput("target select gpu-b", null, env);
    expect(first.kind).toBe("message");
    expect(first.message).toContain("gpu-a");

    const second = handleConversationInput("응", first.state, env);
    expect(second.kind).toBe("message");
    expect(second.selection).toMatchObject({target: "gpu-a"});
  });

  it("stores separate conversation scopes for tui and telegram chats", async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "labsync-conversation-"));
    process.env.LABSYNC_HOME = tempRoot;

    await saveConversation("tui", {
      scope: "tui",
      pendingIntent: "status",
      awaitingField: "project",
      slots: {project: null, target: null, action: "status", prompt: null, patch: {}},
      lastProject: "demo",
      lastTarget: "gpu",
      updatedAt: "2026-04-13T00:00:00.000Z"
    });
    await saveConversation("telegram:123", {
      scope: "telegram:123",
      pendingIntent: "prepare",
      awaitingField: "target",
      slots: {project: "demo", target: null, action: "prepare", prompt: null, patch: {}},
      lastProject: "demo",
      lastTarget: null,
      updatedAt: "2026-04-13T00:00:00.000Z"
    });

    const tui = await loadConversation("tui");
    const telegram = await loadConversation("telegram:123");

    expect(tui?.pendingIntent).toBe("status");
    expect(telegram?.pendingIntent).toBe("prepare");
    expect(telegram?.scope).toBe("telegram:123");
  });
});
