import "dotenv/config";
import { randomUUID } from "node:crypto";
import { errors, jwtVerify, SignJWT } from "jose";

type TokenKind = "access" | "refresh";
const issuer = "library-book-management-api";
const algorithm = "HS256";
const encoder = new TextEncoder();

function signingKey(name: string) {
  const value = process.env[name];
  if (!value || encoder.encode(value).length < 32) {
    throw new Error(name + " must be at least 32 bytes");
  }
  return value;
}

const accessSecret = signingKey("JWT_ACCESS_SECRET");
const refreshSecret = signingKey("JWT_REFRESH_SECRET");
if (accessSecret === refreshSecret) throw new Error("JWT signing secrets must differ");

const keys = { access: encoder.encode(accessSecret), refresh: encoder.encode(refreshSecret) };
const refreshLifetime = 7 * 24 * 60 * 60;

function sign(kind: TokenKind, userId: string, tokenId: string, expiresAt: number) {
  return new SignJWT({})
    .setProtectedHeader({ alg: algorithm, typ: kind + "+jwt" })
    .setIssuer(issuer)
    .setAudience(issuer + ":" + kind)
    .setSubject(userId)
    .setJti(tokenId)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(keys[kind]);
}

export async function issueTokens(userId: string) {
  const now = Math.floor(Date.now() / 1000);
  const tokenId = randomUUID();
  const expiry = now + refreshLifetime;
  const [accessToken, refreshToken] = await Promise.all([
    sign("access", userId, randomUUID(), now + 15 * 60),
    sign("refresh", userId, tokenId, expiry),
  ]);
  return {
    body: { accessToken, refreshToken },
    session: { userId, tokenId, expiresAt: new Date(expiry * 1000) },
  };
}

export async function verifyToken(kind: TokenKind, token: string) {
  try {
    const { payload } = await jwtVerify(token, keys[kind], {
      algorithms: [algorithm],
      issuer,
      audience: issuer + ":" + kind,
      typ: kind + "+jwt",
      requiredClaims: ["sub", "jti", "exp", "iat"],
    });
    if (typeof payload.sub === "string" && typeof payload.jti === "string") {
      return { userId: payload.sub, tokenId: payload.jti };
    }
  } catch (error) {
    if (!(error instanceof errors.JOSEError)) throw error;
  }
  return null;
}
