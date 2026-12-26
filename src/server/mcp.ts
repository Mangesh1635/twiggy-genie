import type { Request, Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { connectDb } from "./db.js";
import { verifyToken } from "./lib/auth.js";
import {
  addToCart,
  cancelOrder,
  CommerceError,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  clearCart,
  updateCartItem,
  viewCart,
} from "./services/commerce.js";

/**
 * Remote MCP server, Streamable HTTP, stateless: a fresh McpServer and
 * transport per request, which is what serverless needs. The user id comes
 * only from the verified bearer token and is closed over by every tool —
 * no tool accepts a user id as input, so one user can never act as another.
 * Tools are thin wrappers over the commerce service, so the same guardrails
 * apply here as on REST and in Genie.
 */
function toolResult(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
    structuredContent: data as Record<string, unknown>,
  };
}

function toolError(err: unknown) {
  if (err instanceof CommerceError) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({ error: err.code, details: err.details ?? null }),
        },
      ],
    };
  }
  console.error(err);
  return {
    isError: true,
    content: [{ type: "text" as const, text: JSON.stringify({ error: "server_error" }) }],
  };
}

function wrap<T>(fn: (args: T) => Promise<unknown>) {
  return async (args: T) => {
    try {
      await connectDb();
      return toolResult(await fn(args));
    } catch (err) {
      return toolError(err);
    }
  };
}

export function buildMcpServer(userId: string): McpServer {
  const server = new McpServer({ name: "twiggy-genie", version: "0.1.0" });

  server.registerTool(
    "search_restaurants",
    {
      description:
        "Search open restaurants in the user's city. Returns only dishes that are safe for the user's diet and allergens, with ETA in minutes.",
      inputSchema: {
        query: z.string().max(80).optional().describe("Dish name to search for, e.g. paneer"),
        cuisine: z.string().max(40).optional(),
        city: z.string().max(60).optional().describe("Defaults to the user's profile city"),
        max_price: z.number().int().min(0).optional().describe("Maximum dish price in INR"),
        min_spice: z.number().int().min(0).max(5).optional(),
        max_spice: z.number().int().min(0).max(5).optional(),
        max_eta_minutes: z.number().int().min(1).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      },
    },
    wrap((args) =>
      searchRestaurants(userId, {
        query: args.query,
        cuisine: args.cuisine,
        city: args.city,
        maxPrice: args.max_price,
        minSpice: args.min_spice,
        maxSpice: args.max_spice,
        maxEtaMinutes: args.max_eta_minutes,
        limit: args.limit,
      }),
    ),
  );

  server.registerTool(
    "get_menu",
    {
      description:
        "Full menu for one restaurant. Every dish carries safe_for_user and blocked_reason for this user.",
      inputSchema: { restaurant_id: z.string().min(1) },
    },
    wrap((args) => getMenu(userId, args.restaurant_id)),
  );

  server.registerTool(
    "add_to_cart",
    {
      description:
        "Add a dish to the user's cart. Refused in code if the dish breaks the user's diet or allergens, or the restaurant is closed.",
      inputSchema: {
        dish_id: z.string().min(1),
        quantity: z.number().int().min(1).max(50).default(1),
      },
    },
    wrap((args) => addToCart(userId, args.dish_id, args.quantity)),
  );

  server.registerTool(
    "update_cart_item",
    {
      description: "Set a cart item's quantity. Quantity 0 removes it.",
      inputSchema: {
        dish_id: z.string().min(1),
        quantity: z.number().int().min(0).max(50),
      },
    },
    wrap((args) => updateCartItem(userId, args.dish_id, args.quantity)),
  );

  server.registerTool(
    "clear_cart",
    { description: "Remove every item from the user's cart. Use only when the user asks to start over or replace the cart.", inputSchema: {} },
    wrap(() => clearCart(userId)),
  );

  server.registerTool(
    "view_cart",
    { description: "View the user's current cart with total and budget status.", inputSchema: {} },
    wrap(() => viewCart(userId)),
  );

  server.registerTool(
    "preview_order",
    {
      description:
        "Preview the cart and get a confirmation_id. Show this preview to the user and only place the order after they confirm. The confirmation expires in 10 minutes and dies if the cart changes.",
      inputSchema: {},
    },
    wrap(() => previewOrder(userId)),
  );

  server.registerTool(
    "place_order",
    {
      description:
        "Place the order. Requires the confirmation_id from preview_order; without a valid, unexpired one this always fails. Above INR 2000, ack_high_value must be true after asking the user again.",
      inputSchema: {
        confirmation_id: z.string().min(1),
        ack_high_value: z.boolean().default(false),
      },
    },
    wrap((args) => placeOrder(userId, args.confirmation_id, args.ack_high_value)),
  );

  server.registerTool(
    "track_order",
    {
      description: "Track one of the user's orders and its current status.",
      inputSchema: { order_id: z.string().min(1) },
    },
    wrap((args) => trackOrder(userId, args.order_id)),
  );

  server.registerTool(
    "cancel_order",
    {
      description: "Cancel one of the user's orders if it is still PLACED or ACCEPTED.",
      inputSchema: { order_id: z.string().min(1) },
    },
    wrap((args) => cancelOrder(userId, args.order_id)),
  );

  return server;
}

export async function handleMcp(req: Request, res: Response) {
  const header = req.headers.authorization ?? "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "unauthorized" });
  }
  let userId: string;
  try {
    userId = verifyToken(token);
  } catch {
    return res.status(401).json({ error: "unauthorized" });
  }

  const server = buildMcpServer(userId);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless
    enableJsonResponse: true,
  });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}
