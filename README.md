# Twiggy Genie

Order food from any AI assistant, over MCP. Built for India AI Open Round 2
(AI Engineer, Build).

Live: https://twiggy-genie-ruddy-ten.vercel.app/
MCP endpoint: `https://twiggy-genie-ruddy-ten.vercel.app/mcp`

Three pieces, one deployment:

1. **Twiggy Commerce API** — restaurants, menus, carts, orders, order status
   simulator, seeded from `data/` (120 restaurants, 3,000 dishes).
2. **Twiggy MCP server** — remote Streamable HTTP at `/mcp`, bearer token per
   user. Tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`,
   `preview_order`, `place_order`, `track_order`, `cancel_order`.
3. **Genie web app** — login/signup, restaurant browsing with city, cuisine
   and veg / non-veg / Jain filters, menu pages with add to cart, cart page
   with preview and confirm, order status page, and Genie chat with
   streaming replies, visible tool calls and voice input (Web Speech,
   en-IN), Hinglish requests and confirmations, time-of-day and live
   weather suggestions (Open-Meteo), signup/edit-profile with city, diet,
   budget and allergies, a landing page that opens on the profile city,
   and cuisine food images. Genie uses the same MCP tools as external
   assistants. Extra MCP
   tools beyond the contract 8: `update_cart_item` and `clear_cart`.

## Stack

React + Vite + TypeScript + Tailwind · Node + Express + TypeScript ·
MongoDB Atlas + Mongoose · official MCP TypeScript SDK · Vercel AI SDK ·
Gemini primary LLM (`gemini-2.5-flash-lite`) with Groq (`openai/gpt-oss-120b`) as alternate, selected by `LLM_PROVIDER` · deployed on Vercel (frontend and
Express API in one project, so `/api/*` and `/mcp` share the live domain).

## Run locally

```bash
npm install
cp .env.example .env   # MONGODB_URI, JWT_SECRET, GOOGLE_GENERATIVE_AI_API_KEY
npm run dev            # API on :4000, web on :5173
npm test
```

## Test token for automated tests

```bash
curl -X POST https://twiggy-genie-ruddy-ten.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"..."}  use as: Authorization: Bearer <token>  on /mcp
```

## Evals

`npm run eval` runs all 40 sample intents end to end through Genie, a fresh
eval user per intent, checking each intent's `expect` fields against the
actual cart and reply. It reports task success, constraint violations,
average tool calls, latency and cost, and writes `eval-results.json`.
First full run (26 Dec 2026): **31/40 intents passed (78%)**, 5 constraint
violations, avg 1.43 tool calls, avg latency 6,515 ms, ₹0 on the Gemini
free tier. **Zero diet or allergen violations** - every safety check held.
The 9 failures were completion problems, not guardrail breaks: 5 provider
errors mid-run, 4 cases where Genie searched then asked instead of adding
and previewing, and 1 above-₹2,000 order that did not clearly ask again.
Fixes applied after this run: act-and-preview prompting for clear requests,
explicit above-₹2,000 re-confirmation, and eval pacing with one retry on
provider error. Full per-intent detail is in `eval-results.json`.

## Guardrails

Diet, allergen, closed restaurant, budget and confirmation rules are enforced
in the commerce service layer in code, shared by REST, the MCP server and
Genie — never only in a prompt. Preview re-checks the whole cart against the
current profile. The confirmation id from `preview_order` is stored only as
a SHA-256 hash, bound to user, cart contents and total, 10-minute expiry,
single use; any cart change invalidates it and `place_order` without a
valid id always fails. Above ₹2,000 needs explicit acknowledgement.
Restaurant descriptions are omitted from search and menu responses, so
injected text in the data never reaches an LLM. `place_order` is absent
from Genie's LLM toolbox: deterministic code places the order only when
the user confirms a shown preview.

Notes: dessert restaurants serve only desserts and savoury ones serve no
desserts, and one cart holds one restaurant, so a sweet plus spicy combo
cannot fit one order — Genie explains that, builds one part, and offers
the other as a second order. Restaurant names are flavour text; cuisine
is the truth. AI assistance was used during development; architecture,
guardrail design and verification were done interactively and every module
was tested against the live contract before moving on.

## Test logins

- Demo profile button on the login page: vegetarian, peanut allergy,
  Bengaluru, budget ₹500. No password needed.
- Or create an account with your own city, food type, allergies and budget.
- Automated tests: use the eval token endpoint above.

## Feature status

Done: commerce API, remote MCP server (8 contract tools plus
`update_cart_item` and `clear_cart`), Genie agent with streaming and
visible tool calls, multipage web app with images, signup and edit
profile, cart preview and confirm, vertical order tracking, voice
ordering, Hinglish, time and weather suggestions, eval script.
Partial: group orders (quantity ordering with above-₹2,000 re-confirm;
no split bill).

## AI usage log

AI assistance was used interactively during development for scaffolding,
boilerplate and debugging. Architecture, guardrail design, stack choices
and verification were decided and tested module by module against the
live contract; every module was run and checked before the next began.
Cuisine images and the hero photograph are AI-generated because the
dataset contains no photos. No secrets were shared with any AI tool.
