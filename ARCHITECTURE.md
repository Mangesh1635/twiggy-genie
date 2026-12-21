# Architecture

Filled in as modules land. Planned shape:

- `src/web/` — React Genie UI (chat, tool trace, cart panel, tracking).
- `src/server/` — Express app: auth, commerce API, eval token, MCP endpoint,
  agent endpoint. `app.ts` exports the app without listening; `index.ts`
  listens locally; `api/[...path].ts` and `api/mcp.ts` export the same app as
  Vercel serverless functions.
- Commerce service layer holds every guardrail (diet, allergens, closed
  restaurants, confirmation id, high value acknowledgement) so the MCP tools
  and Genie share one enforcement point.
- Genie calls the MCP tools as an MCP client with the user's token.
- MongoDB collections: users, restaurants, dishes, carts, orders,
  confirmations.
