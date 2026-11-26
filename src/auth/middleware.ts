import type { RequestHandler } from "express";
import { prisma } from "../lib/prisma.js";
import { verifyToken } from "./tokens.js";

export const authenticate: RequestHandler = async (req, res, next) => {
  const raw = req.get("Authorization")?.match(/^Bearer ([^ ]+)$/i)?.[1];
  const identity = raw ? await verifyToken("access", raw) : null;
  const user = identity && await prisma.user.findUnique({
    where: { id: identity.userId },
    select: { id: true, role: true },
  });
  if (!user) {
    res.set("WWW-Authenticate", "Bearer").status(401).json({ error: "Authentication required" });
    return;
  }
  res.locals.user = user;
  next();
};

export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (res.locals.user?.role !== "ADMIN") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }
  next();
};
