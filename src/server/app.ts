import express from "express";

/**
 * The Express app is created here and exported without listening.
 * - Locally, src/server/index.ts calls app.listen().
 * - On Vercel, api/[...path].ts and api/mcp.ts export this same app as a
 *   serverless function, so /api/* and /mcp live on the same domain as the UI.
 */
export function createApp() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "twiggy-genie", time: new Date().toISOString() });
  });

  // Commerce API routes, auth, eval token and the MCP endpoint are added
  // module by module. Unknown API paths return JSON, never the SPA HTML.
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "not_found" });
  });
  app.use("/mcp", (_req, res) => {
    res.status(404).json({ error: "mcp_not_ready" });
  });

  return app;
}

export const app = createApp();
export default app;
