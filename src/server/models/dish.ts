import mongoose, { Schema } from "mongoose";

const dishSchema = new Schema(
  {
    _id: { type: String, required: true },
    restaurantId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    vegType: {
      type: String,
      enum: ["veg", "egg", "nonveg"],
      required: true,
      index: true,
    },
    jainFriendly: { type: Boolean, required: true },
    spiceLevel: { type: Number, required: true, min: 0, max: 5 },
    allergens: { type: [String], default: [] },
    price: { type: Number, required: true },
    prepMinutes: { type: Number, required: true },
    rating: { type: Number, required: true },
  },
  { timestamps: true },
);

dishSchema.index({ vegType: 1, price: 1 });

export type DishDoc = mongoose.InferSchemaType<typeof dishSchema>;
export const Dish =
  mongoose.models.Dish ?? mongoose.model("Dish", dishSchema);