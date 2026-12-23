import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../lib/auth.js";
import { runGenie } from "../services/genie.js";

export const genieRouter = Router();

const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(2000),
      }),
    )
    .min(1)
    .max(40),
  pending_confirmation_id: z.string().optional(),
  stream: z.boolean().default(true),
});

/**
 * POST /api/genie/chat
 * Streaming (default): Server-Sent Events, one JSON GenieEvent per data line.
 * stream:false: single JSON response (used by the eval script).
 */
genieRouter.post("/genie/chat", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "invalid_input", details: parsed.error.issues });
  }
  const { messages, pending_confirmation_id, stream } = parsed.data;

  if (!stream) {
    let reply = "";
    let toolCalls = 0;
    let confirmationId: string | undefined;
    let cart: unknown;
    const events = [];
    for await (const event of runGenie(req.userId!, messages, pending_confirmation_id)) {
      events.push(event);
      if (event.type === "done") {
        reply = event.reply;
        toolCalls = event.tool_calls;
        confirmationId = event.confirmation_id;
      }
      if (event.type === "cart") cart = event.cart;
      if (event.type === "error") {
        return res.status(502).json({ error: event.error, events });
      }
    }
    return res.json({
      reply,
      tool_calls: toolCalls,
      confirmation_id: confirmationId ?? null,
      cart: cart ?? null,
      events,
    });
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  try {
    for await (const event of runGenie(req.userId!, messages, pending_confirmation_id)) {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    }
  } catch (err) {
    console.error(err);
    res.write(`data: ${JSON.stringify({ type: "error", error: "genie_failed" })}\n\n`);
  }
  res.end();
});
