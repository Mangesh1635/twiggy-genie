# Twiggy Genie

Order food from any AI assistant, over MCP. Built for India AI Open Round 2
(AI Engineer, Build).

Three pieces, one deployment:

1. **Twiggy Commerce API** — restaurants, menus, carts, orders, order status
   simulator, seeded from `data/` (120 restaurants, 3,000 dishes).
2. **Twiggy MCP server** — remote Streamable HTTP at `/mcp`, bearer token per
   user. Tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`,
   `preview_order`, `place_order`, `track_order`, `cancel_order`.
3. **Genie web app** — streaming chat, visible tool calls, live cart panel,
   using the same MCP tools.

## Stack

React + Vite + TypeScript + Tailwind · Node + Express + TypeScript ·
MongoDB Atlas + Mongoose · official MCP TypeScript SDK · Vercel AI SDK ·
Groq primary LLM with Gemini fallback · deployed on Vercel (frontend and
Express API in one project, so `/api/*` and `/mcp` share the live domain).

## Run locally

```bash
npm install
cp .env.example .env   # fill in MONGODB_URI, JWT_SECRET, GROQ_API_KEY
npm run dev            # API on :4000, web on :5173
npm test
```

## Test token for automated tests

```bash
curl -X POST https://<live-url>/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"..."}  use as: Authorization: Bearer <token>  on /mcp
```

## Evals

Results land here after the eval run (all 40 sample intents).

## Guardrails

Diet, allergen, closed restaurant, budget and confirmation rules are enforced
in the commerce service layer in code, shared by the MCP server and Genie.
Restaurant text is treated as data, never as instructions.
