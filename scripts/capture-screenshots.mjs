// Capture REAL labsync TUI frames headlessly and render them as polished
// terminal-style SVGs for the README.
//
// Run with:  npx tsx scripts/capture-screenshots.mjs
//
// This renders the actual ink component (src/tui.tsx) via
// ink-testing-library exactly the way tests/tui.test.tsx does, seeds a
// synthetic LABSYNC_HOME, captures each frame to docs/assets/captures/<name>.txt,
// and converts every frame into docs/assets/screenshots/labsync-<name>.svg.

import {EventEmitter} from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

import {ansiToSvg} from "./ansi-to-svg.mjs";

// Minimal headless render harness, mirroring ink-testing-library but with a
// configurable terminal width/height. ink-testing-library hardcodes
// stdout.columns to 100, which clips the wide 3-pane layout; ink itself sizes
// the Yoga root from stdout.columns, so we must report the real width here for
// the captured frame to match the live TUI at that size.
class FakeStdout extends EventEmitter {
  constructor(columns, rows) {
    super();
    this._columns = columns;
    this._rows = rows;
    this.frames = [];
    this._lastFrame = undefined;
    this.write = (frame) => {
      this.frames.push(frame);
      this._lastFrame = frame;
    };
    this.lastFrame = () => this._lastFrame;
  }
  get columns() {
    return this._columns;
  }
  get rows() {
    return this._rows;
  }
}

class FakeStdin extends EventEmitter {
  constructor() {
    super();
    this.isTTY = true;
    this.write = (data) => this.emit("data", data);
  }
  setEncoding() {}
  setRawMode() {}
  resume() {}
  pause() {}
  ref() {}
  unref() {}
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const CAPTURES_DIR = path.join(REPO_ROOT, "docs", "assets", "captures");
const SCREENSHOTS_DIR = path.join(REPO_ROOT, "docs", "assets", "screenshots");

const NOW = "2026-06-27T09:41:18.000Z";
const EARLIER = "2026-06-27T09:12:04.000Z";
const YESTERDAY = "2026-06-26T22:30:51.000Z";

// Synthetic, clearly-fake data. No real personal information.
function buildConfig(language) {
  return {
    hosts: {
      "gpu-lab": {
        sshAlias: "gpu-lab",
        displayName: "GPU Lab (A6000 x4)",
        notes: "Primary training box",
        defaultRemoteRoot: "~/projects",
        clearAllForwardingsForNonInteractive: false,
        manualForwardNotes: "8888 -> jupyter"
      },
      "home-lab": {
        sshAlias: "home-lab",
        displayName: "Home Lab (3090)",
        notes: "Overnight experiments",
        defaultRemoteRoot: "~/work",
        clearAllForwardingsForNonInteractive: false,
        manualForwardNotes: ""
      }
    },
    projects: {
      "vision-train": {path: "__PROJECT_VISION__", defaultTarget: "gpu"},
      "nlp-finetune": {path: "__PROJECT_NLP__", defaultTarget: "spot"}
    },
    ui: {language, theme: "dark", showTimestamps: true},
    startup: {
      rememberLastProject: true,
      rememberLastTarget: true,
      defaultProject: "vision-train",
      defaultHost: "gpu-lab"
    },
    behavior: {commandHistorySize: 50, confirmBeforeShell: true, confirmBeforeAttach: false},
    profiles: {
      "nightly-smoke": {project: "vision-train", target: "gpu", action: "smoke", args: []},
      "ft-run": {project: "nlp-finetune", target: "spot", action: "run", args: ["finetune"]}
    },
    telegram: {
      enabled: true,
      mode: "polling",
      botTokenEnv: "TELEGRAM_BOT_TOKEN",
      allowedUserIds: [],
      allowedChatIds: []
    }
  };
}

function buildState() {
  return {
    active: {},
    history: [
      {
        id: "job-doctor-001",
        key: "vision-train/gpu",
        action: "doctor",
        project: "vision-train",
        target: "gpu",
        status: "success",
        startedAt: NOW,
        endedAt: NOW,
        detail: "ssh ok | conda env ready | rsync ok",
        summary: {host: "gpu-lab", env: "vision"},
        nextSteps: [],
        sessionName: null,
        errorCode: null
      },
      {
        id: "job-prepare-001",
        key: "vision-train/gpu",
        action: "prepare",
        project: "vision-train",
        target: "gpu",
        status: "success",
        startedAt: EARLIER,
        endedAt: EARLIER,
        detail: "synced 1,284 files | conda env vision created",
        summary: {files: "1284"},
        nextSteps: [],
        sessionName: null,
        errorCode: null
      },
      {
        id: "job-smoke-001",
        key: "nlp-finetune/spot",
        action: "smoke",
        project: "nlp-finetune",
        target: "spot",
        status: "error",
        startedAt: YESTERDAY,
        endedAt: YESTERDAY,
        detail: "CUDA out of memory on spot instance",
        summary: {},
        nextSteps: ["reduce batch size", "retry on gpu-lab"],
        sessionName: null,
        errorCode: "E_OOM"
      }
    ],
    conversations: {tui: null, telegram: {}}
  };
}

function buildManifest(project, targets) {
  return {
    project,
    targets,
    sync: {
      engine: "scp-tar",
      exclude: ["data/raw", "*.ckpt"],
      pullPaths: ["metrics.json", "checkpoints", "runs"],
      pushBefore: ["prepare", "smoke", "run", "codexRun"]
    },
    commands: {
      finetune: "python train.py --config configs/ft.yaml",
      eval: "python eval.py"
    },
    codex: {cwd: "."}
  };
}

async function seedHome(language) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "labsync-shot-"));
  const visionPath = path.join(home, "projects", "vision-train");
  const nlpPath = path.join(home, "projects", "nlp-finetune");
  await fs.mkdir(path.join(visionPath, ".labsync"), {recursive: true});
  await fs.mkdir(path.join(nlpPath, ".labsync"), {recursive: true});

  const config = buildConfig(language);
  config.projects["vision-train"].path = visionPath;
  config.projects["nlp-finetune"].path = nlpPath;

  await fs.writeFile(path.join(home, "config.json"), JSON.stringify(config, null, 2), "utf8");
  await fs.writeFile(path.join(home, "state.json"), JSON.stringify(buildState(), null, 2), "utf8");

  await fs.writeFile(
    path.join(visionPath, ".labsync", "project.json"),
    JSON.stringify(
      buildManifest("vision-train", {
        gpu: {host: "gpu-lab", remotePath: "~/projects/vision-train", condaEnv: "vision"},
        backup: {host: "home-lab", remotePath: "~/work/vision-train", condaEnv: "vision"}
      }),
      null,
      2
    ),
    "utf8"
  );
  await fs.writeFile(
    path.join(nlpPath, ".labsync", "project.json"),
    JSON.stringify(
      buildManifest("nlp-finetune", {
        spot: {host: "gpu-lab", remotePath: "~/projects/nlp-finetune", condaEnv: "nlp"}
      }),
      null,
      2
    ),
    "utf8"
  );

  return home;
}

async function captureFrame({language, columns, rows}) {
  const home = await seedHome(language);
  process.env.LABSYNC_HOME = home;
  process.env.LABSYNC_DISABLE_INPUT = "1";
  process.env.LABSYNC_TUI_COLUMNS = String(columns);
  process.env.LABSYNC_TUI_ROWS = String(rows);

  const stdin = process.stdin;
  stdin.ref = () => undefined;
  stdin.unref = () => undefined;

  // Render the real ink component (src/tui.tsx) directly via ink's render
  // with a fake stdout sized to the requested width — same approach as
  // ink-testing-library (used by tests/tui.test.tsx) but width-configurable.
  const {render: inkRender} = await import("ink");
  const {LabsyncService} = await import("../src/ops.js");
  const {launchTui} = await import("../src/tui.js");

  const stdout = new FakeStdout(columns, rows);
  const fakeStdin = new FakeStdin();
  const instance = inkRender(launchTui(new LabsyncService(() => undefined)), {
    stdout,
    stdin: fakeStdin,
    stderr: new FakeStdout(columns, rows),
    debug: true,
    exitOnCtrlC: false,
    patchConsole: false
  });
  // Let async buildViewModel resolve (config/state/manifest reads).
  await new Promise((r) => setTimeout(r, 250));
  const frame = stdout.lastFrame();
  instance.unmount();

  await fs.rm(home, {recursive: true, force: true});
  delete process.env.LABSYNC_HOME;
  delete process.env.LABSYNC_TUI_COLUMNS;
  delete process.env.LABSYNC_TUI_ROWS;

  return frame ?? "";
}

const TARGETS = [
  {name: "home-ko-wide", language: "ko", columns: 170, rows: 42, title: "labsync — Session Rail + Activity + Inspector"},
  {name: "home-en-wide", language: "en", columns: 170, rows: 42, title: "labsync — Session Rail + Activity + Inspector"},
  {name: "home-narrow", language: "ko", columns: 80, rows: 36, title: "labsync — narrow / single-column"}
];

async function main() {
  await fs.mkdir(CAPTURES_DIR, {recursive: true});
  await fs.mkdir(SCREENSHOTS_DIR, {recursive: true});

  const results = [];
  for (const target of TARGETS) {
    const frame = await captureFrame(target);
    const txtPath = path.join(CAPTURES_DIR, `${target.name}.txt`);
    await fs.writeFile(txtPath, frame, "utf8");

    const svg = ansiToSvg(frame, {title: target.title});
    const svgPath = path.join(SCREENSHOTS_DIR, `labsync-${target.name}.svg`);
    await fs.writeFile(svgPath, svg, "utf8");

    const dim = /width="(\d+)" height="(\d+)"/.exec(svg);
    results.push({
      name: target.name,
      txtPath,
      svgPath,
      width: dim ? dim[1] : "?",
      height: dim ? dim[2] : "?",
      hasProject: frame.includes("vision-train"),
      hasRail: frame.includes("Session Rail") || frame.includes("세션 레일")
    });
    // eslint-disable-next-line no-console
    console.log(`captured ${target.name}: ${svgPath} (${results.at(-1).width}x${results.at(-1).height}) project=${results.at(-1).hasProject} rail=${results.at(-1).hasRail}`);
  }

  // Command palette: drive via stdin is unreliable with LABSYNC_DISABLE_INPUT=1
  // (the useInput hook is disabled, so keypresses are ignored). Skipping.
  // eslint-disable-next-line no-console
  console.log("\nNOTE: command-palette frame skipped (useInput is disabled under LABSYNC_DISABLE_INPUT=1; driving stdin would be unreliable).");

  // eslint-disable-next-line no-console
  console.log("\nSummary:");
  for (const r of results) {
    // eslint-disable-next-line no-console
    console.log(`  ${r.svgPath}  ${r.width}x${r.height}`);
  }

  process.exit(0);
}

main().catch((error) => {
  // eslint-disable-next-line no-console
  console.error(error);
  process.exit(1);
});
