import {describe, expect, it} from "vitest";

import {parseComposerInput} from "../src/command-parser.js";
import {resolveLocale, telegramHelpText, t} from "../src/i18n.js";

describe("i18n and composer parsing", () => {
  it("resolves supported locales and falls back from invalid values", () => {
    expect(resolveLocale("ko", "en-US")).toBe("ko");
    expect(resolveLocale("en", "ko-KR")).toBe("en");
    expect(resolveLocale("auto", "ko-KR")).toBe("ko");
    expect(resolveLocale("weird", "en-US")).toBe("en");
  });

  it("parses slash commands, legacy colon aliases, and plain hints", () => {
    expect(parseComposerInput("/doctor demo gpu")).toMatchObject({mode: "command", parts: ["doctor", "demo", "gpu"]});
    expect(parseComposerInput(":telegram status")).toMatchObject({mode: "command", parts: ["telegram", "status"]});
    expect(parseComposerInput("what does prepare do")).toMatchObject({mode: "hint", text: "what does prepare do"});
  });

  it("renders localized strings for both locales", () => {
    expect(t("ko", "section.home")).toBe("홈");
    expect(t("en", "section.home")).toBe("Home");
  });

  it("renders localized telegram help", () => {
    expect(telegramHelpText("ko", "demo")).toContain("기본 프로젝트");
    expect(telegramHelpText("en", "demo")).toContain("default project");
    expect(telegramHelpText("ko", "demo")).toContain("/projects");
  });
});
