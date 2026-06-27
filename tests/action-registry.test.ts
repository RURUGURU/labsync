import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {afterEach, describe, expect, it} from "vitest";

import {executeAction} from "../src/action-registry.js";
import {LabsyncService} from "../src/ops.js";

describe("action registry", () => {
  let tempRoot = "";

  afterEach(async () => {
    delete process.env.LABSYNC_HOME;
    delete process.env.LABSYNC_REPO_ROOT;
    if (tempRoot) {
      await fs.rm(tempRoot, {recursive: true, force: true});
      tempRoot = "";
    }
  });

  it("executes management actions through shared specs", async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "labsync-actions-"));
    process.env.LABSYNC_HOME = path.join(tempRoot, "app");
    process.env.LABSYNC_REPO_ROOT = tempRoot;
    const service = new LabsyncService();

    const hostResult = await executeAction(service, "hostAdd", {
      name: "gpu",
      host: {
        sshAlias: "gpu-alias",
        displayName: "GPU Lab",
        notes: "",
        defaultRemoteRoot: "~/projects",
        clearAllForwardingsForNonInteractive: true,
        manualForwardNotes: ""
      }
    }, {authMode: "auto"});
    expect(hostResult.title).toContain("host gpu");

    await executeAction(service, "projectAdd", {
      name: "demo",
      path: "demo",
      defaultTarget: null
    }, {authMode: "auto"});

    await executeAction(service, "targetAdd", {
      project: "demo",
      targetName: "gpu",
      target: {
        host: "gpu",
        remotePath: "~/remote/demo",
        condaEnv: "demo-env"
      }
    }, {authMode: "auto"});

    const startupResult = await executeAction(service, "startupUpdate", {
      defaultProject: "demo",
      rememberLastTarget: false
    }, {authMode: "auto"});
    expect(startupResult.summary.defaultProject).toBe("demo");
    expect(startupResult.summary.rememberLastTarget).toBe("no");

    const uiResult = await executeAction(service, "uiUpdate", {
      language: "en",
      theme: "light",
      showTimestamps: false
    }, {authMode: "auto"});
    expect(uiResult.summary.language).toBe("en");
    expect(uiResult.summary.theme).toBe("light");

    const listResult = await executeAction(service, "targetList", {project: "demo"}, {authMode: "auto"});
    expect(listResult.logs.join("\n")).toContain("gpu");
  });

  it("validates action arguments with zod schemas", async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "labsync-actions-"));
    process.env.LABSYNC_HOME = path.join(tempRoot, "app");
    process.env.LABSYNC_REPO_ROOT = tempRoot;
    const service = new LabsyncService();

    await expect(executeAction(service, "hostAdd", {
      name: "gpu",
      host: {
        sshAlias: "",
        displayName: "",
        notes: "",
        defaultRemoteRoot: null,
        clearAllForwardingsForNonInteractive: false,
        manualForwardNotes: ""
      }
    }, {authMode: "auto"})).rejects.toThrow();
  });
});
