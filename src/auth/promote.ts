import { prisma } from "../lib/prisma.js";

try {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error("Usage: npm run admin:promote -- EMAIL");
  const result = await prisma.user.updateMany({ where: { email }, data: { role: "ADMIN" } });
  if (result.count !== 1) throw new Error("Register the account before promoting it");
  console.log("Account promoted to ADMIN");
} finally {
  await prisma.$disconnect();
}
