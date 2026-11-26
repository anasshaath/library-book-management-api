import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 ** 2 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = await derive(password, salt);
  return salt + ":" + hash.toString("hex");
}

const dummyHash = "0".repeat(32) + ":" + "0".repeat(128);

export async function verifyPassword(password: string, storedHash?: string) {
  const [salt, hash] = (storedHash ?? dummyHash).split(":") as [string, string];
  const candidate = await derive(password, salt);
  return timingSafeEqual(candidate, Buffer.from(hash, "hex")) && storedHash !== undefined;
}
