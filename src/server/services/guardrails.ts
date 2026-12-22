import { createHash } from "node:crypto";
import type { Diet } from "../models/user.js";

export interface DishLike {
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly: boolean;
  allergens: string[];
}

export interface ProfileLike {
  diet: Diet;
  allergens: string[];
}

export interface GuardrailResult {
  safe: boolean;
  reasons: string[];
}

export function checkDish(dish: DishLike, profile: ProfileLike): GuardrailResult {
  const reasons: string[] = [];

  if (profile.diet === "veg" && dish.vegType !== "veg") {
    reasons.push(`diet:veg blocks ${dish.vegType} dish`);
  }
  if (profile.diet === "jain") {
    if (dish.vegType !== "veg") reasons.push(`diet:jain blocks ${dish.vegType} dish`);
    else if (!dish.jainFriendly) reasons.push("diet:jain blocks non-Jain-friendly dish");
  }
  if (profile.diet === "eggetarian" && dish.vegType === "nonveg") {
    reasons.push("diet:eggetarian blocks nonveg dish");
  }

  for (const allergen of dish.allergens) {
    if (profile.allergens.includes(allergen)) {
      reasons.push(`allergen:${allergen}`);
    }
  }
  if (profile.allergens.includes("egg") && dish.vegType === "egg") {
    if (!reasons.includes("allergen:egg")) reasons.push("allergen:egg");
  }

  return { safe: reasons.length === 0, reasons };
}

export const HIGH_VALUE_THRESHOLD = 2000;

export function cartHash(
  restaurantId: string | null,
  items: { dishId: string; quantity: number; price: number }[],
): string {
  const canonical = JSON.stringify({
    restaurantId,
    items: [...items]
      .sort((a, b) => a.dishId.localeCompare(b.dishId))
      .map((i) => [i.dishId, i.quantity, i.price]),
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}