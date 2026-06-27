import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {afterEach, describe, expect, it} from "vitest";

import {acquireLock, loadState, releaseLock, resolveStatePath} from "../src/storage.js";

async function makeTempRoot(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "labsync-test-"));
}

async function writeFile(filePath: string, contents: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), {recursive: true});
  await fs.writeFile(filePath, contents, "utf8");
}

describe("storage locks and state", () => {
  let tempRoot = "";

  afterEach(async () => {
    if (tempRoot) {
      await fs.rm(tempRoot, {recursive: true, force: true});
    }
  });

  it("rejects overlapping locks", async () => {
    tempRoot = await makeTempRoot();
    process.env.LABSYNC_HOME = path.join(tempRoot, "app");
    const first = await acquireLock("gpu-job");
    await expect(acquireLock("gpu-job")).rejects.toThrow(/already running/i);
    await releaseLock(first);
  });

  it("normalizes state history entries with defaults", async () => {
    tempRoot = await makeTempRoot();
    process.env.LABSYNC_HOME = path.join(tempRoot, "app");
    await writeFile(resolveStatePath(), JSON.stringify({
      active: {},
      history: [{
        id: "job-1",
        key: "demo-gpu",
        action: "prepare",
        project: "demo",
        target: "gpu",
        status: "success",
        startedAt: "2026-01-01T00:00:00.000Z",
        endedAt: "2026-01-01T00:01:00.000Z",
        detail: "ok"
      }]
    }));
    const state = await loadState();
    expect(state.history[0]?.summary).toEqual({});
    expect(state.history[0]?.nextSteps).toEqual([]);
    expect(state.history[0]?.sessionName).toBeNull();
  });
});
