import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {render} from "ink-testing-library";
import {afterEach, describe, expect, it} from "vitest";

import {LabsyncService} from "../src/ops.js";
import {buildPaletteSuggestions, getLayoutMode, launchTui, sliceWindow} from "../src/tui.js";

describe("Ink TUI", () => {
  let tempRoot = "";

  afterEach(async () => {
    delete process.env.LABSYNC_HOME;
    delete process.env.LABSYNC_DISABLE_INPUT;
    delete process.env.LABSYNC_TUI_COLUMNS;
    delete process.env.LABSYNC_TUI_ROWS;
    if (tempRoot) {
      await fs.rm(tempRoot, {recursive: true, force: true});
      tempRoot = "";
    }
  });

  async function writeConfig(language: "en" | "ko" = "en"): Promise<void> {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "labsync-tui-"));
    process.env.LABSYNC_HOME = tempRoot;
    process.env.LABSYNC_DISABLE_INPUT = "1";
    (process.stdin as NodeJS.ReadStream & {ref?: () => void; unref?: () => void}).ref = () => undefined;
    (process.stdin as NodeJS.ReadStream & {ref?: () => void; unref?: () => void}).unref = () => undefined;
    await fs.writeFile(path.join(tempRoot, "config.json"), JSON.stringify({
      hosts: {},
      projects: {},
      ui: {language, theme: "dark", showTimestamps: true},
      startup: {rememberLastProject: true, rememberLastTarget: true, defaultProject: null, defaultHost: null},
      behavior: {commandHistorySize: 50, confirmBeforeShell: true, confirmBeforeAttach: false},
      profiles: {},
      telegram: {enabled: false, mode: "polling", botTokenEnv: "TELEGRAM_BOT_TOKEN", allowedUserIds: [], allowedChatIds: []}
    }), "utf8");
  }

  it("classifies responsive layout widths", () => {
    expect(getLayoutMode(160)).toBe("wide");
    expect(getLayoutMode(120)).toBe("medium");
    expect(getLayoutMode(80)).toBe("narrow");
  });

  it("windows long lists around the current cursor", () => {
    expect(sliceWindow(["a", "b", "c", "d", "e"], 3, 3)).toEqual({start: 2, items: ["c", "d", "e"]});
  });

  it("builds command palette suggestions from current selection", () => {
    const suggestions = buildPaletteSuggestions("en", {host: null, project: "demo", target: "gpu", profile: null});
    expect(suggestions.map((item) => item.command)).toContain("/doctor");
    expect(suggestions.map((item) => item.command)).toContain("/project select demo");
  });

  it("renders the home view as summary plus vertical quick actions", async () => {
    await writeConfig("en");
    process.env.LABSYNC_TUI_COLUMNS = "170";
    process.env.LABSYNC_TUI_ROWS = "44";
    const view = render(launchTui(new LabsyncService()));
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(view.lastFrame()).toContain("Session Rail");
    expect(view.lastFrame()).toContain("Activity");
    expect(view.lastFrame()).toContain("Quick actions");
    expect(view.lastFrame()).toContain("Last success");
    expect(view.lastFrame()).toContain("Command palette");
    expect(view.lastFrame()).toContain("Inspector");
    expect(view.lastFrame()).not.toContain("Recent runs");
    view.unmount();
  });

  it("renders the narrow layout without inline inspector", async () => {
    await writeConfig("en");
    process.env.LABSYNC_TUI_COLUMNS = "84";
    process.env.LABSYNC_TUI_ROWS = "34";
    const view = render(launchTui(new LabsyncService()));
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(view.lastFrame()).toContain("Command palette");
    expect(view.lastFrame()).not.toContain("Session Rail");
    expect(view.lastFrame()).not.toContain("Inspector");
    view.unmount();
  });
});
