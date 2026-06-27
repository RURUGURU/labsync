// ANSI (SGR) -> polished "terminal window" SVG converter.
//
// Parses a rendered terminal frame containing ANSI SGR escape codes (as
// produced by ink/chalk) and emits a self-contained SVG that mimics a macOS
// terminal window: dark background, title bar with three traffic-light dots,
// and the frame rendered cell-by-cell in a monospace font.
//
// Supported SGR codes: 0 (reset), 1 (bold), 2 (dim), 7 (inverse),
// 22 (normal intensity), 27 (no inverse), 30-37 + 90-97 (fg),
// 40-47 + 100-107 (bg), 39 (default fg), 49 (default bg).
//
// Box-drawing / Unicode characters are kept as-is in the emitted <text>.

const CELL_W = 8.4;
const CELL_H = 17;
const FONT_SIZE = 13.5;
const PAD_X = 14;
const PAD_Y = 12;
const TITLEBAR_H = 30;
const BG = "#0d1117";
const TITLEBAR_BG = "#161b22";
const DEFAULT_FG = "#c9d1d9";

// 16-colour palette (GitHub-dark-ish), tuned for readability on #0d1117.
// Index 0-7 = standard, 8-15 = bright.
const PALETTE = [
  "#484f58", // 0 black (use a visible grey so "black" text isn't invisible)
  "#ff7b72", // 1 red
  "#3fb950", // 2 green
  "#d29922", // 3 yellow
  "#58a6ff", // 4 blue
  "#bc8cff", // 5 magenta
  "#39c5cf", // 6 cyan
  "#b1bac4", // 7 white
  "#6e7681", // 8 bright black
  "#ffa198", // 9 bright red
  "#56d364", // 10 bright green
  "#e3b341", // 11 bright yellow
  "#79c0ff", // 12 bright blue
  "#d2a8ff", // 13 bright magenta
  "#56d4dd", // 14 bright cyan
  "#f0f6fc"  // 15 bright white
];

// East-Asian wide / fullwidth detection. ink (and the terminal) advance two
// cells for these glyphs, so the converter must too or box-drawing borders that
// follow Korean/CJK text drift out of alignment.
function charWidth(ch) {
  const cp = ch.codePointAt(0);
  if (cp === undefined) return 1;
  if (
    (cp >= 0x1100 && cp <= 0x115f) || // Hangul Jamo
    (cp >= 0x2e80 && cp <= 0x303e) || // CJK Radicals .. Kangxi
    (cp >= 0x3041 && cp <= 0x33ff) || // Hiragana, Katakana, CJK symbols
    (cp >= 0x3400 && cp <= 0x4dbf) || // CJK Ext A
    (cp >= 0x4e00 && cp <= 0x9fff) || // CJK Unified
    (cp >= 0xa000 && cp <= 0xa4cf) || // Yi
    (cp >= 0xac00 && cp <= 0xd7a3) || // Hangul Syllables
    (cp >= 0xf900 && cp <= 0xfaff) || // CJK Compatibility Ideographs
    (cp >= 0xfe30 && cp <= 0xfe4f) || // CJK Compatibility Forms
    (cp >= 0xff00 && cp <= 0xff60) || // Fullwidth Forms
    (cp >= 0xffe0 && cp <= 0xffe6) || // Fullwidth signs
    (cp >= 0x1f300 && cp <= 0x1faff) || // emoji / pictographs
    (cp >= 0x20000 && cp <= 0x3fffd) // CJK Ext B+
  ) {
    return 2;
  }
  return 1;
}

function defaultStyle() {
  return {fg: null, bg: null, bold: false, dim: false, inverse: false};
}

function applySgr(style, codes) {
  // codes: array of numbers from one escape sequence (already split on ;)
  let i = 0;
  while (i < codes.length) {
    const code = codes[i];
    if (code === 0) {
      Object.assign(style, defaultStyle());
    } else if (code === 1) {
      style.bold = true;
    } else if (code === 2) {
      style.dim = true;
    } else if (code === 7) {
      style.inverse = true;
    } else if (code === 22) {
      style.bold = false;
      style.dim = false;
    } else if (code === 27) {
      style.inverse = false;
    } else if (code === 39) {
      style.fg = null;
    } else if (code === 49) {
      style.bg = null;
    } else if (code >= 30 && code <= 37) {
      style.fg = code - 30;
    } else if (code >= 90 && code <= 97) {
      style.fg = code - 90 + 8;
    } else if (code >= 40 && code <= 47) {
      style.bg = code - 40;
    } else if (code >= 100 && code <= 107) {
      style.bg = code - 100 + 8;
    } else if (code === 38 || code === 48) {
      // 256-colour / truecolour: 38;5;n or 38;2;r;g;b
      const target = code === 38 ? "fg" : "bg";
      if (codes[i + 1] === 5) {
        style[target] = {x256: codes[i + 2]};
        i += 2;
      } else if (codes[i + 1] === 2) {
        style[target] = {rgb: [codes[i + 2], codes[i + 3], codes[i + 4]]};
        i += 4;
      }
    }
    i += 1;
  }
}

function resolveColor(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return PALETTE[value] ?? DEFAULT_FG;
  if (value.rgb) {
    const [r, g, b] = value.rgb;
    return `#${[r, g, b].map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, "0")).join("")}`;
  }
  if (typeof value.x256 === "number") {
    const n = value.x256;
    if (n < 16) return PALETTE[n] ?? DEFAULT_FG;
    if (n >= 232) {
      const level = Math.round(((n - 232) / 23) * 255);
      const h = level.toString(16).padStart(2, "0");
      return `#${h}${h}${h}`;
    }
    const c = n - 16;
    const r = Math.floor(c / 36);
    const g = Math.floor((c % 36) / 6);
    const b = c % 6;
    const conv = (v) => (v === 0 ? 0 : 55 + v * 40).toString(16).padStart(2, "0");
    return `#${conv(r)}${conv(g)}${conv(b)}`;
  }
  return null;
}

function cellColors(style) {
  let fg = resolveColor(style.fg) ?? DEFAULT_FG;
  let bg = resolveColor(style.bg);
  if (style.inverse) {
    const realBg = bg ?? BG;
    bg = fg;
    fg = realBg;
  }
  return {fg, bg};
}

// Parse a frame string into a grid of styled cells.
// Returns {rows: cell[][], cols, rowCount}
function parseFrame(frame) {
  const ansiRe = /\[([0-9;]*)m/g;
  const lines = frame.replace(/\r/g, "").split("\n");
  const rows = [];
  const style = defaultStyle();
  let maxCols = 0;

  for (const line of lines) {
    const cells = [];
    let lastIndex = 0;
    let match;
    ansiRe.lastIndex = 0;
    let col = 0;
    const pushText = (text) => {
      for (const ch of text) {
        const w = charWidth(ch);
        cells.push({ch, style: {...style}, col, w});
        col += w;
      }
    };
    while ((match = ansiRe.exec(line)) !== null) {
      pushText(line.slice(lastIndex, match.index));
      const params = match[1] === "" ? [0] : match[1].split(";").map((n) => Number.parseInt(n, 10));
      applySgr(style, params);
      lastIndex = ansiRe.lastIndex;
    }
    pushText(line.slice(lastIndex));
    rows.push(cells);
    if (col > maxCols) maxCols = col;
  }
  return {rows, cols: maxCols, rowCount: rows.length};
}

function escapeXml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function svgColorAttr(value) {
  return value;
}

export function ansiToSvg(frame, options = {}) {
  const {
    title = "labsync",
    cellW = CELL_W,
    cellH = CELL_H,
    fontSize = FONT_SIZE
  } = options;

  const {rows, cols} = parseFrame(frame);
  const gridCols = Math.max(cols, 1);
  const gridRows = rows.length;

  const contentW = gridCols * cellW;
  const contentH = gridRows * cellH;
  const width = Math.ceil(contentW + PAD_X * 2);
  const height = Math.ceil(contentH + PAD_Y * 2 + TITLEBAR_H);

  const fontStack = "'SFMono-Regular', 'JetBrains Mono', 'Fira Code', Consolas, 'Liberation Mono', Menlo, monospace";

  const bgRects = [];
  const textSpans = [];

  for (let r = 0; r < rows.length; r += 1) {
    const cells = rows[r];
    const yTop = TITLEBAR_H + PAD_Y + r * cellH;
    const yText = yTop + cellH - Math.round((cellH - fontSize) / 2) - 2;

    // First pass: background runs (column-aware so wide glyphs reserve 2 cells).
    let i = 0;
    while (i < cells.length) {
      const {bg} = cellColors(cells[i].style);
      if (!bg) {
        i += 1;
        continue;
      }
      let j = i;
      while (j < cells.length && cellColors(cells[j].style).bg === bg) {
        j += 1;
      }
      const startCol = cells[i].col;
      const endCol = cells[j - 1].col + cells[j - 1].w;
      const x = PAD_X + startCol * cellW;
      const w = (endCol - startCol) * cellW;
      bgRects.push(
        `<rect x="${x.toFixed(1)}" y="${yTop.toFixed(1)}" width="${w.toFixed(1)}" height="${cellH.toFixed(1)}" fill="${svgColorAttr(bg)}"/>`
      );
      i = j;
    }

    // Second pass: text runs grouped by identical fg + bold/dim AND uniform
    // glyph width, anchored at the run's exact column so every cell advances by
    // a fixed multiple of cellW (perfect monospace alignment, CJK included).
    i = 0;
    while (i < cells.length) {
      const cell = cells[i];
      if (cell.ch === " ") {
        i += 1;
        continue;
      }
      const {fg} = cellColors(cell.style);
      const bold = cell.style.bold;
      const dim = cell.style.dim;
      const w = cell.w;
      let j = i;
      let text = "";
      let advance = 0;
      while (j < cells.length) {
        const c = cells[j];
        const cc = cellColors(c.style);
        if (c.style.bold !== bold || c.style.dim !== dim || c.w !== w) break;
        if (c.ch === " ") {
          const next = cells[j + 1];
          if (!next || next.ch === " ") break;
          const nc = cellColors(next.style);
          if (nc.fg !== fg || next.style.bold !== bold || next.style.dim !== dim || next.w !== w) break;
          text += " ";
          advance += w;
          j += 1;
          continue;
        }
        if (cc.fg !== fg) break;
        text += c.ch;
        advance += w;
        j += 1;
      }
      const x = PAD_X + cell.col * cellW;
      const attrs = [
        `x="${x.toFixed(1)}"`,
        `y="${yText.toFixed(1)}"`,
        `xml:space="preserve"`,
        `fill="${svgColorAttr(fg)}"`,
        `textLength="${(advance * cellW).toFixed(1)}"`,
        `lengthAdjust="spacingAndGlyphs"`
      ];
      if (bold) attrs.push(`font-weight="bold"`);
      if (dim) attrs.push(`opacity="0.6"`);
      textSpans.push(`<text ${attrs.join(" ")}>${escapeXml(text)}</text>`);
      i = j;
    }
  }

  const dots = [
    {cx: 20, fill: "#ff5f56"},
    {cx: 40, fill: "#ffbd2e"},
    {cx: 60, fill: "#27c93f"}
  ]
    .map((d) => `<circle cx="${d.cx}" cy="${(TITLEBAR_H / 2).toFixed(1)}" r="6" fill="${d.fill}"/>`)
    .join("");

  const titleText = escapeXml(title);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${fontStack}">
  <defs>
    <clipPath id="round"><rect x="0" y="0" width="${width}" height="${height}" rx="10" ry="10"/></clipPath>
  </defs>
  <g clip-path="url(#round)">
    <rect x="0" y="0" width="${width}" height="${height}" fill="${BG}"/>
    <rect x="0" y="0" width="${width}" height="${TITLEBAR_H}" fill="${TITLEBAR_BG}"/>
    ${dots}
    <text x="${(width / 2).toFixed(1)}" y="${(TITLEBAR_H / 2 + 4).toFixed(1)}" fill="#8b949e" font-size="12.5" text-anchor="middle" font-family="${fontStack}">${titleText}</text>
    <g font-size="${fontSize}" dominant-baseline="alphabetic">
${bgRects.map((s) => "      " + s).join("\n")}
${textSpans.map((s) => "      " + s).join("\n")}
    </g>
  </g>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="10" ry="10" fill="none" stroke="#30363d" stroke-width="1"/>
</svg>
`;
}

export {parseFrame};
