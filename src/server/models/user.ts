import mongoose, { Schema } from "mongoose";

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export const ALLERGENS = [
  "peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish",
] as const;
export type Allergen = (typeof ALLERGENS)[number];

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    name: { type: String, default: "" },
    isEval: { type: Boolean, default: false },
    profile: {
      address: { type: String, default: "" },
      city: { type: String, default: "Bengaluru" },
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      diet: { type: String, enum: DIETS, default: "veg" },
      allergens: { type: [String], default: [] },
      budget: { type: Number, default: 500 },
    },
  },
  { timestamps: true },
);

export type UserDoc = mongoose.InferSchemaType<typeof userSchema>;
export const User = mongoose.models.User ?? mongoose.model("User", userSchema);