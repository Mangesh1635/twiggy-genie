# Architecture

## Diagram

```mermaid
flowchart LR
  U[User browser] -->|React app| V[Vercel deployment]
  A[External AI assistant] -->|MCP Streamable HTTP, bearer token| V
  V --> API[Express API]
  V --> MCP[MCP server /mcp]
  API --> SVC[Commerce service + guardrails]
  MCP --> SVC
  V --> GENIE[Genie agent, Vercel AI SDK]
  GENIE -->|MCP client, in-memory transport| MCP
  SVC --> DB[(MongoDB Atlas)]
```

One deployment serves the frontend, `/api/*` and `/mcp` on one domain.
Genie is an MCP client of the same server external assistants use, so
there is exactly one tool surface and one guardrail layer.

## Data model

- `restaurants` / `dishes`: seeded from `data/`, string `_id` equal to the
  dataset id (`R001`, `D0001`) so automated tests can use them directly.
  Seed is idempotent (bulk upserts), safe to run repeatedly.
- `users`: email, bcrypt password hash, profile (diet, allergens, city,
  budget, optional coordinates).
- `carts`: one active cart per user, embedded item snapshots, one
  restaurant per cart.
- `confirmations`: SHA-256 hash of the preview confirmation id only,
  bound to user, cart hash and total, 10-minute expiry, single use.
- `orders`: item snapshots, total, ETA, placed-at; status is a pure
  function of elapsed time, so the simulator is stateless-safe.

## Key decisions and trade-offs

- Guardrails in the commerce service layer, shared by REST, MCP and
  Genie. A prompt can be argued with; code cannot. Trade-off: every rule
  needs a code path and a test.
- `place_order` is absent from Genie's LLM toolbox. Deterministic code
  places the order only after the user confirms a shown preview.
  Trade-off: one extra round trip, in exchange for no hallucinated orders.
- Confirmation ids are hashed, expiring and single-use, and any cart
  change invalidates them. Trade-off: stale previews must be re-shown.
- Restaurant descriptions are omitted from search and menu responses, so
  injected text in the data never reaches an LLM. Trade-off: less
  flavour text in results.
- Stateless MCP (fresh server per request, JSON responses) so it runs on
  serverless. Trade-off: no server-initiated notifications.
- LLM provider is an env var: Gemini primary for its free-tier limits,
  Groq alternate. Trade-off: behaviour can differ slightly per provider,
  so safety never depends on the model.
- MongoDB over Postgres because the catalogue is document-shaped and the
  dataset ids map naturally to string `_id`s.
