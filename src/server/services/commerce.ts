import { randomBytes } from "node:crypto";
import { Cart } from "../models/cart.js";
import { Confirmation } from "../models/confirmation.js";
import { Dish } from "../models/dish.js";
import { Order, type OrderStatus } from "../models/order.js";
import { Restaurant } from "../models/restaurant.js";
import { User } from "../models/user.js";
import { cartHash, checkDish, hashToken, HIGH_VALUE_THRESHOLD } from "./guardrails.js";

type CartItem = { dishId: string; name: string; price: number; quantity: number; vegType: string; allergens: string[]; prepMinutes: number };
type OrderItem = { dishId: string; name: string; price: number; quantity: number };

export class CommerceError extends Error {
  constructor(
    public code: string,
    public status = 400,
    public details?: unknown,
  ) {
    super(code);
  }
}

const CITY_CENTRES: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Travel at ~25 km/h in city traffic plus a 5 minute buffer, rounded up. */
export function travelMinutes(distanceKm: number): number {
  return Math.ceil((distanceKm / 25) * 60) + 5;
}

export function etaMinutes(prepMinutes: number, distanceKm: number): number {
  return prepMinutes + travelMinutes(distanceKm);
}

/** Order simulator: status is a pure function of elapsed time (stateless-safe). */
export function simulatedStatus(placedAt: Date, now = new Date()): OrderStatus {
  const seconds = (now.getTime() - placedAt.getTime()) / 1000;
  if (seconds < 30) return "PLACED";
  if (seconds < 90) return "ACCEPTED";
  if (seconds < 180) return "PREPARING";
  if (seconds < 300) return "OUT_FOR_DELIVERY";
  return "DELIVERED";
}

async function getUser(userId: string) {
  const user = await User.findById(userId);
  if (!user) throw new CommerceError("user_not_found", 404);
  return user;
}

function userLocation(user: Awaited<ReturnType<typeof getUser>>, city?: string) {
  // Browsing another city: measure ETA from that city's centre, not home.
  if (city && city !== user.profile.city && CITY_CENTRES[city]) return CITY_CENTRES[city];
  const centre = CITY_CENTRES[user.profile.city] ?? CITY_CENTRES.Bengaluru;
  if (user.profile.lat != null && user.profile.lng != null) {
    // Ignore stale coordinates far from the profile city (old defaults).
    if (haversineKm(user.profile.lat, user.profile.lng, centre.lat, centre.lng) <= 60) {
      return { lat: user.profile.lat, lng: user.profile.lng };
    }
  }
  return centre;
}

function dishView(dish: InstanceType<typeof Dish>, profile: { diet: never; allergens: string[] }) {
  const check = checkDish(dish, profile as never);
  return {
    id: dish._id,
    restaurant_id: dish.restaurantId,
    name: dish.name,
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    spice_level: dish.spiceLevel,
    allergens: dish.allergens,
    price: dish.price,
    prep_minutes: dish.prepMinutes,
    rating: dish.rating,
    safe_for_user: check.safe,
    blocked_reason: check.safe ? null : check.reasons.join("; "),
  };
}

export interface SearchOptions {
  query?: string;
  cuisine?: string;
  city?: string;
  maxPrice?: number;
  minSpice?: number;
  maxSpice?: number;
  maxEtaMinutes?: number;
  limit?: number;
}

export async function searchRestaurants(userId: string, opts: SearchOptions = {}) {
  const user = await getUser(userId);
  const city = opts.city ?? user.profile.city;
  const loc = userLocation(user, city);

  const restaurantFilter: Record<string, unknown> = { city, isOpen: true };
  if (opts.cuisine) {
    // Fuzzy: "Indian" should match "North Indian" / "South Indian".
    const esc = opts.cuisine.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    restaurantFilter.cuisine = new RegExp(esc, "i");
  }
  const restaurants = await Restaurant.find(restaurantFilter).lean();
  const byId = new Map(restaurants.map((r) => [r._id, r]));

  const dishFilter: Record<string, unknown> = { restaurantId: { $in: [...byId.keys()] } };
  if (opts.maxPrice != null) dishFilter.price = { $lte: opts.maxPrice };
  if (opts.minSpice != null || opts.maxSpice != null) {
    dishFilter.spiceLevel = {
      ...(opts.minSpice != null ? { $gte: opts.minSpice } : {}),
      ...(opts.maxSpice != null ? { $lte: opts.maxSpice } : {}),
    };
  }
  if (opts.query) {
    // Tokenised OR match: "spicy paneer" matches dishes containing either word,
    // so adjectives in the query never zero out results.
    const words = opts.query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
    if (words.length) {
      dishFilter.name = new RegExp(
        words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"),
        "i",
      );
    }
  }
  const dishes = await Dish.find(dishFilter).lean();

  const grouped = new Map<string, typeof dishes>();
  for (const dish of dishes) {
    if (!checkDish(dish as never, user.profile as never).safe) continue;
    const list = grouped.get(dish.restaurantId) ?? [];
    list.push(dish);
    grouped.set(dish.restaurantId, list);
  }

  const results = [];
  for (const [restaurantId, safeDishes] of grouped) {
    const r = byId.get(restaurantId)!;
    const distance = haversineKm(loc.lat, loc.lng, r.lat, r.lng);
    const minPrep = Math.min(...safeDishes.map((d) => d.prepMinutes));
    const eta = etaMinutes(minPrep, distance);
    if (opts.maxEtaMinutes != null && eta > opts.maxEtaMinutes) continue;
    results.push({
      id: r._id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      rating: r.rating,
      price_band: r.priceBand,
      is_open: r.isOpen,
      open_hours: r.openHours,
      distance_km: Math.round(distance * 10) / 10,
      eta_minutes: eta,
      // Description is deliberately omitted: restaurant text is untrusted
      // data and never needs to reach an LLM to order food.
      matching_dishes: safeDishes
        .sort((a, b) => b.rating - a.rating)
        .slice(0, 5)
        .map((d) => dishView(d as never, user.profile as never)),
    });
  }

  results.sort((a, b) => a.eta_minutes - b.eta_minutes || b.rating - a.rating);
  return { city, count: results.length, restaurants: results.slice(0, opts.limit ?? 10) };
}

export async function getMenu(userId: string, restaurantId: string) {
  const user = await getUser(userId);
  const restaurant = await Restaurant.findById(restaurantId).lean();
  if (!restaurant) throw new CommerceError("restaurant_not_found", 404);
  const dishes = await Dish.find({ restaurantId }).lean();
  return {
    restaurant: {
      id: restaurant._id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      rating: restaurant.rating,
      is_open: restaurant.isOpen,
      open_hours: restaurant.openHours,
    },
    dishes: dishes.map((d) => dishView(d as never, user.profile as never)),
  };
}

async function getOrCreateCart(userId: string) {
  let cart = await Cart.findOne({ userId });
  if (!cart) cart = await Cart.create({ userId, restaurantId: null, items: [] });
  return cart;
}

export function cartView(cart: InstanceType<typeof Cart>, budget: number) {
  const total = cart.items.reduce((sum: number, i: CartItem) => sum + i.price * i.quantity, 0);
  return {
    restaurant_id: cart.restaurantId,
    items: cart.items.map((i: CartItem) => ({
      dish_id: i.dishId,
      name: i.name,
      price: i.price,
      quantity: i.quantity,
      line_total: i.price * i.quantity,
    })),
    total,
    budget,
    over_budget: total > budget,
  };
}

export async function viewCart(userId: string) {
  const user = await getUser(userId);
  const cart = await getOrCreateCart(userId);
  return cartView(cart, user.profile.budget);
}

export async function addToCart(userId: string, dishId: string, quantity = 1) {
  const user = await getUser(userId);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
    throw new CommerceError("invalid_quantity");
  }
  const dish = await Dish.findById(dishId);
  if (!dish) throw new CommerceError("dish_not_found", 404);
  const restaurant = await Restaurant.findById(dish.restaurantId);
  if (!restaurant) throw new CommerceError("restaurant_not_found", 404);
  if (!restaurant.isOpen) throw new CommerceError("restaurant_closed", 409);

  const check = checkDish(dish, user.profile as never);
  if (!check.safe) {
    throw new CommerceError("guardrail_blocked", 403, { dish_id: dishId, reasons: check.reasons });
  }

  const cart = await getOrCreateCart(userId);
  if (cart.restaurantId && cart.restaurantId !== dish.restaurantId && cart.items.length > 0) {
    throw new CommerceError("cart_restaurant_mismatch", 409, {
      cart_restaurant_id: cart.restaurantId,
      dish_restaurant_id: dish.restaurantId,
    });
  }
  cart.restaurantId = dish.restaurantId;
  const existing = cart.items.find((i: CartItem) => i.dishId === dishId);
  if (existing) {
    existing.quantity = Math.min(50, existing.quantity + quantity);
  } else {
    cart.items.push({
      dishId: dish._id,
      name: dish.name,
      price: dish.price,
      quantity,
      vegType: dish.vegType,
      allergens: dish.allergens,
      prepMinutes: dish.prepMinutes,
    } as never);
  }
  await cart.save();
  return cartView(cart, user.profile.budget);
}

export async function updateCartItem(userId: string, dishId: string, quantity: number) {
  const user = await getUser(userId);
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new CommerceError("invalid_quantity");
  }
  const cart = await getOrCreateCart(userId);
  const item = cart.items.find((i: CartItem) => i.dishId === dishId);
  if (!item) throw new CommerceError("item_not_in_cart", 404);
  if (quantity === 0) {
    cart.items = cart.items.filter((i: CartItem) => i.dishId !== dishId) as never;
    if (cart.items.length === 0) cart.restaurantId = null;
  } else {
    item.quantity = quantity;
  }
  await cart.save();
  return cartView(cart, user.profile.budget);
}

export async function clearCart(userId: string) {
  const user = await getUser(userId);
  const cart = await getOrCreateCart(userId);
  cart.items = [] as never;
  cart.restaurantId = null;
  await cart.save();
  return cartView(cart, user.profile.budget);
}

export async function previewOrder(userId: string) {
  const user = await getUser(userId);
  const cart = await getOrCreateCart(userId);
  if (!cart.restaurantId || cart.items.length === 0) throw new CommerceError("cart_empty", 409);
  const restaurant = await Restaurant.findById(cart.restaurantId);
  if (!restaurant) throw new CommerceError("restaurant_not_found", 404);
  if (!restaurant.isOpen) throw new CommerceError("restaurant_closed", 409);

  // Re-check every item against the CURRENT profile: it may have changed
  // since the items were added.
  for (const item of cart.items) {
    const dish = await Dish.findById(item.dishId);
    if (!dish) throw new CommerceError("dish_not_found", 404);
    const check = checkDish(dish, user.profile as never);
    if (!check.safe) {
      throw new CommerceError("guardrail_blocked", 403, { dish_id: item.dishId, reasons: check.reasons });
    }
  }

  const view = cartView(cart, user.profile.budget);
  const rawId = randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await Confirmation.create({
    userId,
    tokenHash: hashToken(rawId),
    cartHash: cartHash(cart.restaurantId, cart.items),
    total: view.total,
    highValue: view.total > HIGH_VALUE_THRESHOLD,
    expiresAt,
  });

  return {
    confirmation_id: rawId,
    restaurant_id: cart.restaurantId,
    restaurant_name: restaurant.name,
    items: view.items,
    total: view.total,
    budget: view.budget,
    over_budget: view.over_budget,
    requires_high_value_ack: view.total > HIGH_VALUE_THRESHOLD,
    expires_at: expiresAt.toISOString(),
  };
}

export async function placeOrder(
  userId: string,
  confirmationId: string,
  ackHighValue = false,
) {
  const user = await getUser(userId);
  if (!confirmationId) throw new CommerceError("confirmation_required", 403);

  // Confirmation checks come before the cart check: a successful order
  // clears the cart, so reusing a confirmation id must still report
  // confirmation_already_used, not cart_empty.
  const confirmation = await Confirmation.findOne({
    userId,
    tokenHash: hashToken(confirmationId),
  });
  if (!confirmation) throw new CommerceError("confirmation_invalid", 403);
  if (confirmation.usedAt) throw new CommerceError("confirmation_already_used", 409);
  if (confirmation.expiresAt.getTime() < Date.now()) {
    throw new CommerceError("confirmation_expired", 409);
  }

  const cart = await getOrCreateCart(userId);
  if (!cart.restaurantId || cart.items.length === 0) throw new CommerceError("cart_empty", 409);
  const view = cartView(cart, user.profile.budget);
  if (confirmation.cartHash !== cartHash(cart.restaurantId, cart.items) || confirmation.total !== view.total) {
    throw new CommerceError("confirmation_stale_cart_changed", 409);
  }
  if (confirmation.highValue && !ackHighValue) {
    throw new CommerceError("high_value_ack_required", 403, { total: view.total });
  }

  // Consume atomically: only one caller can flip usedAt from null.
  const consumed = await Confirmation.findOneAndUpdate(
    { _id: confirmation._id, usedAt: null },
    { usedAt: new Date() },
    { new: true },
  );
  if (!consumed) throw new CommerceError("confirmation_already_used", 409);

  const restaurant = await Restaurant.findById(cart.restaurantId);
  if (!restaurant) throw new CommerceError("restaurant_not_found", 404);
  if (!restaurant.isOpen) throw new CommerceError("restaurant_closed", 409);
  const loc = userLocation(user, restaurant.city);
  const distance = haversineKm(loc.lat, loc.lng, restaurant.lat, restaurant.lng);
  const eta = etaMinutes(Math.max(...cart.items.map((i: CartItem) => i.prepMinutes)), distance);

  const order = await Order.create({
    userId,
    restaurantId: cart.restaurantId,
    restaurantName: restaurant.name,
    items: cart.items.map((i: CartItem) => ({
      dishId: i.dishId, name: i.name, price: i.price, quantity: i.quantity,
    })),
    total: view.total,
    status: "PLACED",
    etaMinutes: eta,
    placedAt: new Date(),
  });

  cart.items = [] as never;
  cart.restaurantId = null;
  await cart.save();

  return orderView(order);
}

function orderView(order: InstanceType<typeof Order>) {
  return {
    order_id: String(order._id),
    restaurant_id: order.restaurantId,
    restaurant_name: order.restaurantName,
    items: order.items.map((i: OrderItem) => ({
      dish_id: i.dishId, name: i.name, price: i.price, quantity: i.quantity,
    })),
    total: order.total,
    status: order.status,
    eta_minutes: order.etaMinutes,
    placed_at: order.placedAt.toISOString(),
  };
}

async function getOwnedOrder(userId: string, orderId: string) {
  const order = await Order.findOne({ _id: orderId, userId });
  if (!order) throw new CommerceError("order_not_found", 404);
  if (order.status !== "CANCELLED" && order.status !== "DELIVERED") {
    const current = simulatedStatus(order.placedAt);
    if (current !== order.status) {
      order.status = current;
      await order.save();
    }
  }
  return order;
}

export async function trackOrder(userId: string, orderId: string) {
  return orderView(await getOwnedOrder(userId, orderId));
}

export async function cancelOrder(userId: string, orderId: string) {
  const order = await getOwnedOrder(userId, orderId);
  if (order.status !== "PLACED" && order.status !== "ACCEPTED") {
    throw new CommerceError("order_not_cancellable", 409, { status: order.status });
  }
  order.status = "CANCELLED";
  order.cancelledAt = new Date();
  await order.save();
  return orderView(order);
}

export async function listOrders(userId: string) {
  const orders = await Order.find({ userId }).sort({ placedAt: -1 }).limit(20);
  const views = [];
  for (const o of orders) views.push(orderView(await getOwnedOrder(userId, String(o._id))));
  return { orders: views };
}
