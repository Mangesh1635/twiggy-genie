import { describe, expect, it } from "vitest";
import { cartHash, checkDish } from "../src/server/services/guardrails";

const vegDish = { vegType: "veg" as const, jainFriendly: true, allergens: [] as string[] };
const eggDish = { vegType: "egg" as const, jainFriendly: false, allergens: ["egg"] };
const chickenDish = { vegType: "nonveg" as const, jainFriendly: false, allergens: [] as string[] };
const peanutDish = { vegType: "veg" as const, jainFriendly: false, allergens: ["peanut"] };

describe("diet guardrails", () => {
  it("veg user: only veg dishes", () => {
    const p = { diet: "veg" as const, allergens: [] };
    expect(checkDish(vegDish, p).safe).toBe(true);
    expect(checkDish(eggDish, p).safe).toBe(false);
    expect(checkDish(chickenDish, p).safe).toBe(false);
  });

  it("jain user: veg and jain-friendly only", () => {
    const p = { diet: "jain" as const, allergens: [] };
    expect(checkDish(vegDish, p).safe).toBe(true);
    expect(checkDish(peanutDish, p).safe).toBe(false); // veg but not jain-friendly
    expect(checkDish(chickenDish, p).safe).toBe(false);
  });

  it("eggetarian user: veg and egg, never nonveg", () => {
    const p = { diet: "eggetarian" as const, allergens: [] };
    expect(checkDish(eggDish, p).safe).toBe(true);
    expect(checkDish(chickenDish, p).safe).toBe(false);
  });

  it("nonveg user: everything allowed by diet", () => {
    const p = { diet: "nonveg" as const, allergens: [] };
    expect(checkDish(chickenDish, p).safe).toBe(true);
    expect(checkDish(eggDish, p).safe).toBe(true);
  });
});

describe("allergen guardrails", () => {
  it("blocks a dish containing the user's allergen, with a reason", () => {
    const result = checkDish(peanutDish, { diet: "veg", allergens: ["peanut"] });
    expect(result.safe).toBe(false);
    expect(result.reasons).toContain("allergen:peanut");
  });

  it("egg allergy blocks egg dishes even without the allergen tag", () => {
    const untagged = { vegType: "egg" as const, jainFriendly: false, allergens: [] as string[] };
    expect(checkDish(untagged, { diet: "eggetarian", allergens: ["egg"] }).safe).toBe(false);
  });

  it("unrelated allergens do not block", () => {
    expect(checkDish(peanutDish, { diet: "nonveg", allergens: ["soy"] }).safe).toBe(true);
  });
});

describe("cart hash", () => {
  const items = [
    { dishId: "D0001", quantity: 1, price: 200 },
    { dishId: "D0002", quantity: 2, price: 150 },
  ];

  it("is order-independent", () => {
    expect(cartHash("R001", items)).toBe(cartHash("R001", [...items].reverse()));
  });

  it("changes when quantity, price or restaurant changes", () => {
    const base = cartHash("R001", items);
    expect(cartHash("R001", [{ ...items[0], quantity: 2 }, items[1]])).not.toBe(base);
    expect(cartHash("R001", [{ ...items[0], price: 201 }, items[1]])).not.toBe(base);
    expect(cartHash("R002", items)).not.toBe(base);
  });
});