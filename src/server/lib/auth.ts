import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";

export interface AuthedRequest extends Request {
  userId?: string;
}

function secret(): string {
  const value = process.env.JWT_SECRET;
  if (!value) throw new Error("JWT_SECRET is not set");
  return value;
}

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, secret(), { expiresIn: "7d" });
}

export function verifyToken(token: string): string {
  const payload = jwt.verify(token, secret());
  if (typeof payload === "string" || !payload.sub) {
    throw new Error("invalid_token");
  }
  return String(payload.sub);
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "unauthorized" });
  }
  try {
    req.userId = verifyToken(token);
    next();
  } catch {
    return res.status(401).json({ error: "unauthorized" });
  }
}