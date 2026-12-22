import "dotenv/config";
import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import { connectDb } from "../src/server/db.js";
import { Restaurant } from "../src/server/models/restaurant.js";
import { Dish } from "../src/server/models/dish.js";

async function main() {
  await connectDb();

  const restaurants = JSON.parse(
    await readFile(new URL("../data/restaurants.json", import.meta.url), "utf8"),
  ) as Array<Record<string, unknown>>;
  const dishes = JSON.parse(
    await readFile(new URL("../data/dishes.json", import.meta.url), "utf8"),
  ) as Array<Record<string, unknown>>;

  await Restaurant.bulkWrite(
    restaurants.map((r) => ({
      updateOne: {
        filter: { _id: r.id as string },
        update: {
          $set: {
            name: r.name, city: r.city, cuisine: r.cuisine,
            description: r.description, lat: r.lat, lng: r.lng,
            rating: r.rating, openHours: r.open_hours,
            isOpen: r.is_open, priceBand: r.price_band,
          },
        },
        upsert: true,
      },
    })),
  );

  await Dish.bulkWrite(
    dishes.map((d) => ({
      updateOne: {
        filter: { _id: d.id as string },
        update: {
          $set: {
            restaurantId: d.restaurant_id, name: d.name,
            vegType: d.veg_type, jainFriendly: d.jain_friendly,
            spiceLevel: d.spice_level, allergens: d.allergens,
            price: d.price, prepMinutes: d.prep_minutes, rating: d.rating,
          },
        },
        upsert: true,
      },
    })),
  );

  const [restaurantCount, dishCount, closedCount] = await Promise.all([
    Restaurant.countDocuments(),
    Dish.countDocuments(),
    Restaurant.countDocuments({ isOpen: false }),
  ]);
  console.log(
    `Seeded: ${restaurantCount} restaurants (${closedCount} closed), ${dishCount} dishes`,
  );

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});