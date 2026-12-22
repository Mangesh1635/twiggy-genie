import mongoose, { Schema } from "mongoose";

const cartItemSchema = new Schema(
  {
    dishId: { type: String, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1, max: 50 },
    vegType: { type: String, enum: ["veg", "egg", "nonveg"], required: true },
    allergens: { type: [String], default: [] },
    prepMinutes: { type: Number, required: true },
  },
  { _id: false },
);

const cartSchema = new Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    restaurantId: { type: String, default: null },
    items: { type: [cartItemSchema], default: [] },
  },
  { timestamps: true },
);

export type CartDoc = mongoose.InferSchemaType<typeof cartSchema>;
export const Cart = mongoose.models.Cart ?? mongoose.model("Cart", cartSchema);