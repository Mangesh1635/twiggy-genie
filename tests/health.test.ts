import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/server/app";

describe("health", () => {
  it("responds ok", async () => {
    const res = await request(createApp()).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("returns JSON 404 for unknown API paths", async () => {
    const res = await request(createApp()).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("not_found");
  });
});
