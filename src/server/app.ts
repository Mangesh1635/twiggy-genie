import express from "express";
import { authRouter } from "./routes/auth.js";
import { commerceRouter } from "./routes/commerce.js";
import { handleMcp } from "./mcp.js";
import { genieRouter } from "./routes/genie.js";

/**
 * The Express app is created here and exported without listening.
 * - Locally, src/server/index.ts calls app.listen().
 * - On Vercel, api/index.ts (via vercel.json rewrites) and api/mcp.ts export this same app as a
 *   serverless function, so /api/* and /mcp live on the same domain as the UI.
 */
export function createApp() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "twiggy-genie", time: new Date().toISOString() });
  });

  // Canonical endpoint is /mcp. On Vercel it rewrites to the /api/mcp
  // function, so Express must answer on both paths. This must be mounted
  // before the /api catch-all below, or /api/mcp would hit that first.
  app.post(["/mcp", "/api/mcp"], (req, res, next) => {
    handleMcp(req, res).catch(next);
  });
  app.use(["/mcp", "/api/mcp"], (_req, res) => {
    res.status(405).json({ error: "method_not_allowed" });
  });

  app.use("/api", authRouter);
  app.use("/api", commerceRouter);
  app.use("/api", genieRouter);

  // Unknown API paths return JSON, never the SPA HTML.
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "not_found" });
  });

  app.use(
    (err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      console.error(err);
      res.status(500).json({ error: "server_error" });
    },
  );

  return app;
}

export const app = createApp();
export default app;
