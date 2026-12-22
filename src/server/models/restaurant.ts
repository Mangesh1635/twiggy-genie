import mongoose, { Schema } from "mongoose";

const restaurantSchema = new Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    city: { type: String, required: true, index: true },
    cuisine: { type: String, required: true },
    description: { type: String, default: "" },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    rating: { type: Number, required: true },
    openHours: { type: String, required: true },
    isOpen: { type: Boolean, required: true, index: true },
    priceBand: { type: Number, required: true },
  },
  { timestamps: true },
);

restaurantSchema.index({ city: 1, cuisine: 1 });

export type RestaurantDoc = mongoose.InferSchemaType<typeof restaurantSchema>;
export const Restaurant =
  mongoose.models.Restaurant ??
  mongoose.model("Restaurant", restaurantSchema);