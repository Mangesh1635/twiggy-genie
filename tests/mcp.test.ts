import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/server/app";
import { signToken } from "../src/server/lib/auth";

beforeAll(() => {
  process.env.JWT_SECRET = "test-secret";
});

const rpc = (method: string, params: unknown = {}) => ({
  jsonrpc: "2.0",
  id: 1,
  method,
  params,
});

describe("mcp endpoint", () => {
  it("rejects requests without a bearer token", async () => {
    const res = await request(createApp()).post("/mcp").send(rpc("tools/list"));
    expect(res.status).toBe(401);
  });

  it("lists the 8 contract tools plus update_cart_item and clear_cart", async () => {
    const token = signToken("user-123");
    const res = await request(createApp())
      .post("/mcp")
      .set("Authorization", `Bearer ${token}`)
      .set("Accept", "application/json, text/event-stream")
      .send(rpc("tools/list"));
    expect(res.status).toBe(200);
    const names = res.body.result.tools.map((t: { name: string }) => t.name).sort();
    expect(names).toEqual(
      [
        "add_to_cart",
        "cancel_order",
        "clear_cart",
        "get_menu",
        "place_order",
        "preview_order",
        "search_restaurants",
        "track_order",
        "update_cart_item",
        "view_cart",
      ].sort(),
    );
  });
});
