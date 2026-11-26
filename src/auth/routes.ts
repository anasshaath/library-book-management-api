import { Router } from "express";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { hashPassword, verifyPassword } from "./password.js";
import { issueTokens, verifyToken } from "./tokens.js";

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const registration = z.strictObject({ email, password: z.string().min(12).max(128) });
const login = z.strictObject({ email, password: z.string().min(1).max(128) });
const refresh = z.strictObject({ refreshToken: z.string().min(1).max(4096) });
const publicUser = { id: true, email: true, role: true } as const;

export const authRouter = Router();
authRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

authRouter.post("/register", async (req, res) => {
  const input = registration.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ error: "Provide a valid email and a password of 12–128 characters" });
    return;
  }
  const passwordHash = await hashPassword(input.data.password);
  try {
    const user = await prisma.user.create({
      data: { email: input.data.email, passwordHash },
      select: publicUser,
    });
    res.status(201).json(user);
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
    res.status(409).json({ error: "Email already registered" });
  }
});

authRouter.post("/login", async (req, res) => {
  const input = login.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ error: "Invalid login request" });
    return;
  }
  const user = await prisma.user.findUnique({ where: { email: input.data.email } });
  const valid = await verifyPassword(input.data.password, user?.passwordHash);
  if (!user || !valid) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }
  const tokens = await issueTokens(user.id);
  await prisma.refreshSession.create({ data: tokens.session });
  res.json(tokens.body);
});

authRouter.post("/refresh", async (req, res) => {
  const input = refresh.safeParse(req.body);
  const identity = input.success && await verifyToken("refresh", input.data.refreshToken);
  if (!identity) {
    res.status(401).json({ error: "Invalid refresh token" });
    return;
  }
  const tokens = await issueTokens(identity.userId);
  const updated = await prisma.refreshSession.updateMany({
    where: { ...identity, expiresAt: { gt: new Date() } },
    data: { tokenId: tokens.session.tokenId, expiresAt: tokens.session.expiresAt },
  });
  if (updated.count !== 1) {
    res.status(401).json({ error: "Invalid refresh token" });
    return;
  }
  res.json(tokens.body);
});

authRouter.post("/logout", async (req, res) => {
  const input = refresh.safeParse(req.body);
  const identity = input.success && await verifyToken("refresh", input.data.refreshToken);
  if (identity) await prisma.refreshSession.deleteMany({ where: identity });
  res.sendStatus(204);
});
