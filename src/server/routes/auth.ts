import { Router } from "express";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { connectDb } from "../db.js";
import { ALLERGENS, DIETS, User } from "../models/user.js";
import { requireAuth, signToken, type AuthedRequest } from "../lib/auth.js";

export const profileSchema = z.object({
  address: z.string().max(300).optional(),
  city: z.string().min(1).max(60).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  diet: z.enum(DIETS).optional(),
  allergens: z.array(z.enum(ALLERGENS)).max(7).optional(),
  budget: z.number().int().min(0).max(100_000).optional(),
});

export const evalTokenSchema = z.object({
  diet: z.enum(DIETS),
  allergens: z.array(z.enum(ALLERGENS)).default([]),
  city: z.string().min(1).max(60),
  budget: z.number().int().min(0).max(100_000).default(500),
});

const credentialsSchema = z.object({
  email: z.email(),
  password: z.string().min(8).max(100),
  name: z.string().max(80).optional(),
  profile: profileSchema.optional(),
});

function publicUser(user: InstanceType<typeof User>) {
  return { id: String(user._id), email: user.email, name: user.name, profile: user.profile };
}

export const authRouter = Router();

// Connect only for this router's own paths, so unknown /api/* paths still
// fall through to the JSON 404 without touching the database.
authRouter.use(["/auth", "/profile", "/eval"], async (_req, _res, next) => {
  try {
    await connectDb();
    next();
  } catch (err) {
    next(err);
  }
});

authRouter.post("/auth/signup", async (req, res) => {
  const parsed = credentialsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "invalid_input", details: parsed.error.issues });
  }
  const { email, password, name, profile } = parsed.data;
  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) return res.status(409).json({ error: "email_taken" });

  const user = await User.create({
    email,
    passwordHash: await bcrypt.hash(password, 10),
    name: name ?? "",
    profile: profile ?? {},
  });
  return res.status(201).json({ token: signToken(String(user._id)), user: publicUser(user) });
});

authRouter.post("/auth/login", async (req, res) => {
  const parsed = credentialsSchema.pick({ email: true, password: true }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "invalid_input" });
  const { email, password } = parsed.data;
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ error: "invalid_credentials" });
  }
  return res.json({ token: signToken(String(user._id)), user: publicUser(user) });
});

authRouter.get("/profile", requireAuth, async (req: AuthedRequest, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(404).json({ error: "user_not_found" });
  return res.json({ user: publicUser(user) });
});

authRouter.patch("/profile", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "invalid_input", details: parsed.error.issues });
  }
  const user = await User.findById(req.userId);
  if (!user) return res.status(404).json({ error: "user_not_found" });
  Object.assign(user.profile, parsed.data);
  await user.save();
  return res.json({ user: publicUser(user) });
});

authRouter.post("/eval/token", async (req, res) => {
  const parsed = evalTokenSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "invalid_input", details: parsed.error.issues });
  }
  const user = await User.create({
    email: `eval-${randomUUID()}@twiggy.local`,
    passwordHash: await bcrypt.hash(randomUUID(), 10),
    name: "Eval user",
    isEval: true,
    profile: parsed.data,
  });
  return res.json({ token: signToken(String(user._id)) });
});