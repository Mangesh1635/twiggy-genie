import { beforeAll, describe, expect, it } from "vitest";
import { evalTokenSchema } from "../src/server/routes/auth";
import { signToken, verifyToken } from "../src/server/lib/auth";

beforeAll(() => {
  process.env.JWT_SECRET = "test-secret";
});

describe("eval token contract", () => {
  it("accepts the brief's exact profile shape", () => {
    const parsed = evalTokenSchema.safeParse({
      diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500,
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects an unknown diet and allergen", () => {
    expect(evalTokenSchema.safeParse({ diet: "keto", allergens: [], city: "Pune", budget: 1 }).success).toBe(false);
    expect(evalTokenSchema.safeParse({ diet: "veg", allergens: ["milk"], city: "Pune", budget: 1 }).success).toBe(false);
  });
});

describe("jwt", () => {
  it("round-trips the user id", () => {
    expect(verifyToken(signToken("user-123"))).toBe("user-123");
  });

  it("rejects a tampered token", () => {
    const token = signToken("user-123");
    expect(() => verifyToken(token.slice(0, -2) + "xx")).toThrow();
  });
});