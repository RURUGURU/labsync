import {describe, expect, it} from "vitest";

import {asBooleanLenient, asBooleanStrict, asNullableLenient, asNullableStrict, parseNumberList} from "../src/coerce.js";

describe("coercion helpers", () => {
  it("asBooleanStrict recognizes truthy/falsy tokens and throws on garbage", () => {
    expect(asBooleanStrict(undefined)).toBeUndefined();
    expect(asBooleanStrict("yes")).toBe(true);
    expect(asBooleanStrict("off")).toBe(false);
    expect(() => asBooleanStrict("maybe")).toThrow("Invalid boolean value: maybe");
  });

  it("asBooleanLenient returns false on unrecognized values instead of throwing", () => {
    expect(asBooleanLenient("on")).toBe(true);
    expect(asBooleanLenient("maybe")).toBe(false);
    expect(asBooleanLenient("")).toBe(false);
  });

  it("asNullableStrict preserves undefined and does not treat empty as null", () => {
    expect(asNullableStrict(undefined)).toBeUndefined();
    expect(asNullableStrict("")).toBe("");
    expect(asNullableStrict("   ")).toBe("   ");
    expect(asNullableStrict("clear")).toBeNull();
    expect(asNullableStrict("-")).toBeNull();
    expect(asNullableStrict("value")).toBe("value");
  });

  it("asNullableLenient treats empty/whitespace as null", () => {
    expect(asNullableLenient("")).toBeNull();
    expect(asNullableLenient("   ")).toBeNull();
    expect(asNullableLenient("null")).toBeNull();
    expect(asNullableLenient("-")).toBeNull();
    expect(asNullableLenient("value")).toBe("value");
  });

  it("parseNumberList parses comma-separated integers and drops non-numbers", () => {
    expect(parseNumberList("1, 2 ,3")).toEqual([1, 2, 3]);
    expect(parseNumberList("")).toEqual([]);
    expect(parseNumberList("1,abc,4")).toEqual([1, 4]);
  });
});
