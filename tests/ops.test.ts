import {describe, expect, it} from "vitest";

import {
  buildCodexRunCommand,
  buildCodexOpenCommand,
  buildRemoteBashScript,
  quoteRemotePath,
  buildScpDownloadArgs,
  buildScpUploadArgs,
  buildSshArgs,
  buildTarCreateArgs,
  buildTmuxSessionName,
  cmdQuote
} from "../src/ops.js";

describe("command builders", () => {
  it("builds ssh args with batch mode and forward clearing", () => {
    expect(buildSshArgs({
      sshAlias: "gpu-box",
      displayName: "",
      notes: "",
      defaultRemoteRoot: "~/projects",
      clearAllForwardingsForNonInteractive: true,
      manualForwardNotes: ""
    }, {batchMode: true})).toEqual([
      "-o",
      "StrictHostKeyChecking=accept-new",
      "-o",
      "ClearAllForwardings=yes",
      "-o",
      "BatchMode=yes",
      "gpu-box"
    ]);
  });

  it("builds tar create args with excludes", () => {
    expect(buildTarCreateArgs("C:/repo", "C:/tmp/app.tgz", [".venv", "data"])).toEqual([
      "-czf",
      "C:/tmp/app.tgz",
      "--exclude",
      ".venv",
      "--exclude",
      "data",
      "-C",
      "C:/repo",
      "."
    ]);
  });

  it("builds remote bash script as a single ssh command fragment", () => {
    expect(buildRemoteBashScript("echo hello && pwd")).toEqual([
      "bash -lc 'echo hello && pwd'"
    ]);
  });

  it("builds scp args", () => {
    const host = {
      sshAlias: "gpu-box",
      displayName: "",
      notes: "",
      defaultRemoteRoot: null,
      clearAllForwardingsForNonInteractive: false,
      manualForwardNotes: ""
    };
    expect(buildScpUploadArgs("C:/tmp/app.tgz", host, "$HOME/archive.tgz")).toEqual([
      "C:/tmp/app.tgz",
      "gpu-box:$HOME/archive.tgz"
    ]);
    expect(buildScpDownloadArgs(host, "$HOME/archive.tgz", "C:/tmp/app.tgz")).toEqual([
      "gpu-box:$HOME/archive.tgz",
      "C:/tmp/app.tgz"
    ]);
  });

  it("builds tmux session and codex command", () => {
    expect(buildTmuxSessionName("cnn-smoke-example", "gpu")).toBe("labsync-cnn-smoke-example-gpu");
    expect(buildCodexRunCommand("C:/repo", "hello world")).toContain("codex");
  });

  it("quotes windows local commands safely", () => {
    expect(cmdQuote("C:\\repo\\project")).toBe("C:\\repo\\project");
    expect(buildCodexOpenCommand("C:\\Users\\you\\Desktop\\labsync")).toContain("codex -C C:\\Users\\you\\Desktop\\labsync");
    expect(buildCodexRunCommand("C:\\repo", "hello world")).toContain("\"hello world\"");
  });

  it("keeps remote $HOME expansion intact", () => {
    expect(quoteRemotePath("~/test/app")).toBe("\"$HOME/test/app\"");
  });
});
