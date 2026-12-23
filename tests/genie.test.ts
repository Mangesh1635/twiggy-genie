import { describe, expect, it } from "vitest";
import {
  isAffirmative,
  isContextualWithoutContext,
  needsClarification,
} from "../src/server/services/genie";

describe("genie deterministic turns", () => {
  it("recognises confirmations, including Hinglish", () => {
    expect(isAffirmative("yes")).toBe(true);
    expect(isAffirmative("haan, kar do")).toBe(true);
    expect(isAffirmative("place it")).toBe(true);
    expect(isAffirmative("no, wait")).toBe(false);
    expect(isAffirmative("maybe later")).toBe(false);
  });

  it("vague first message needs one clarifying question", () => {
    expect(needsClarification("something nice", false)).toBe(true);
    expect(needsClarification("I'm hungry", false)).toBe(true);
    expect(needsClarification("spicy paneer under 300", false)).toBe(false);
    expect(needsClarification("something nice", true)).toBe(false);
  });

  it("'make it two' with empty cart and no history asks what", () => {
    expect(isContextualWithoutContext("make it two", false, true)).toBe(true);
    expect(isContextualWithoutContext("make it two", true, true)).toBe(false);
    expect(isContextualWithoutContext("make it two", false, false)).toBe(false);
  });
});
