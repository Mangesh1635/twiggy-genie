import { Router, type NextFunction, type Response } from "express";
import { z } from "zod";
import { connectDb } from "../db.js";
import { requireAuth, type AuthedRequest } from "../lib/auth.js";
import {
  addToCart,
  clearCart,
  cancelOrder,
  CommerceError,
  getMenu,
  listOrders,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  updateCartItem,
  viewCart,
} from "../services/commerce.js";

export const commerceRouter = Router();

commerceRouter.use(
  ["/restaurants", "/cart", "/orders"],
  async (_req, _res, next) => {
    try {
      await connectDb();
      next();
    } catch (err) {
      next(err);
    }
  },
  requireAuth,
);

function handle(fn: (req: AuthedRequest) => Promise<unknown>) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      res.json(await fn(req));
    } catch (err) {
      if (err instanceof CommerceError) {
        return res.status(err.status).json({ error: err.code, details: err.details });
      }
      next(err);
    }
  };
}

const searchSchema = z.object({
  query: z.string().max(80).optional(),
  cuisine: z.string().max(40).optional(),
  city: z.string().max(60).optional(),
  max_price: z.coerce.number().int().min(0).optional(),
  min_spice: z.coerce.number().int().min(0).max(5).optional(),
  max_eta_minutes: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

commerceRouter.get(
  "/restaurants",
  handle(async (req) => {
    const q = searchSchema.parse(req.query);
    return searchRestaurants(req.userId!, {
      query: q.query,
      cuisine: q.cuisine,
      city: q.city,
      maxPrice: q.max_price,
      minSpice: q.min_spice,
      maxEtaMinutes: q.max_eta_minutes,
      limit: q.limit,
    });
  }),
);

commerceRouter.get(
  "/restaurants/:id/menu",
  handle((req) => getMenu(req.userId!, String(req.params.id))),
);

const addSchema = z.object({
  dish_id: z.string().min(1),
  quantity: z.number().int().min(1).max(50).default(1),
});

commerceRouter.post(
  "/cart/items",
  handle((req) => {
    const body = addSchema.parse(req.body);
    return addToCart(req.userId!, body.dish_id, body.quantity);
  }),
);

commerceRouter.patch(
  "/cart/items/:dishId",
  handle((req) => {
    const body = z.object({ quantity: z.number().int().min(0).max(50) }).parse(req.body);
    return updateCartItem(req.userId!, String(req.params.dishId), body.quantity);
  }),
);

commerceRouter.get("/cart", handle((req) => viewCart(req.userId!)));
commerceRouter.delete("/cart", handle((req) => clearCart(req.userId!)));

commerceRouter.post("/orders/preview", handle((req) => previewOrder(req.userId!)));

commerceRouter.post(
  "/orders",
  handle((req) => {
    const body = z
      .object({
        confirmation_id: z.string().min(1),
        ack_high_value: z.boolean().default(false),
      })
      .parse(req.body);
    return placeOrder(req.userId!, body.confirmation_id, body.ack_high_value);
  }),
);

commerceRouter.get("/orders", handle((req) => listOrders(req.userId!)));

commerceRouter.get(
  "/orders/:id",
  handle((req) => trackOrder(req.userId!, String(req.params.id))),
);

commerceRouter.post(
  "/orders/:id/cancel",
  handle((req) => cancelOrder(req.userId!, String(req.params.id))),
);
