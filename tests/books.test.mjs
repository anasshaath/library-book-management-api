import { randomUUID, randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../dist/generated/prisma/client.js";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { test } from "node:test";
import "dotenv/config";

const databaseUrl = process.env.TEST_DATABASE_URL;
assert.ok(databaseUrl, "Set TEST_DATABASE_URL to a migrated test database");

const database = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
const signingSecrets = {
  JWT_ACCESS_SECRET: randomBytes(32).toString("hex"),
  JWT_REFRESH_SECRET: randomBytes(32).toString("hex"),
};

async function startServer() {
  const script = `
    import { app } from "./dist/app.js";
    const server = app.listen(0, "127.0.0.1", () =>
      process.send(server.address().port)
    );
  `;
  const child = fork("-e", [script], {
    execArgv: ["--input-type=module"],
    env: { ...process.env, ...signingSecrets, DATABASE_URL: databaseUrl },
  });
  const baseUrl = await Promise.race([
    once(child, "message").then(([port]) => `http://127.0.0.1:${port}/api`),
    once(child, "exit").then(([code]) => { throw new Error(`Server exited: ${code}`); }),
  ]);
  return {
    access: undefined,
    request(path, method = "GET", body, access = this.access) {
      return fetch(baseUrl + (path.startsWith("/auth/") ? path : "/books" + path), {
        method,
        headers: { "Content-Type": "application/json", ...(access && { Authorization: "Bearer " + access }) },
        body: typeof body === "string" ? body : JSON.stringify(body),
      });
    },
    async stop() {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    },
  };
}

async function expectStatus(response, status) {
  assert.equal(response.status, status);
  return status === 204 ? response.text() : response.json();
}

test("book CRUD, validation, and persistence across server restart", { timeout: 20_000 }, async () => {
  let server = await startServer();
  const input = { title: "  Dune  ", author: "Frank Herbert", genre: "Science fiction", available: true };
  let id;
  let secondId;
  const user = { email: randomUUID() + "@example.test", password: "correct horse battery staple" };
  const admin = { ...user, email: randomUUID() + "@example.test" };
  try {
    await expectStatus(await server.request(""), 401);
    await expectStatus(await server.request("/missing"), 401);
    await expectStatus(await server.request("", "POST", input), 401);
    await expectStatus(await server.request("/missing", "PATCH", input), 401);
    await expectStatus(await server.request("/missing", "DELETE"), 401);
    await expectStatus(await server.request("/auth/register", "POST", { ...user, role: "ADMIN" }), 400);
    const registered = await expectStatus(await server.request("/auth/register", "POST", user), 201);
    assert.deepEqual(registered, { id: registered.id, email: user.email, role: "USER" });
    const stored = await database.user.findUniqueOrThrow({ where: { email: user.email } });
    assert.match(stored.passwordHash, /^[a-f0-9]{32}:[a-f0-9]{128}$/);
    await expectStatus(await server.request("/auth/register", "POST", user), 409);
    await expectStatus(await server.request("/auth/login", "POST", { ...user, password: "wrong" }), 401);
    const userTokens = await expectStatus(await server.request("/auth/login", "POST", user), 200);
    await expectStatus(await server.request("", "GET", undefined, userTokens.accessToken), 200);
    await expectStatus(await server.request("", "GET", undefined, userTokens.refreshToken), 401);
    await expectStatus(await server.request("/auth/refresh", "POST", { refreshToken: userTokens.accessToken }), 401);
    await expectStatus(await server.request("", "POST", input, userTokens.accessToken), 403);
    await expectStatus(await server.request("/missing", "PATCH", input, userTokens.accessToken), 403);
    await expectStatus(await server.request("/missing", "DELETE", undefined, userTokens.accessToken), 403);

    const oldRefresh = { refreshToken: userTokens.refreshToken };
    const refreshAttempts = await Promise.all([
      server.request("/auth/refresh", "POST", oldRefresh),
      server.request("/auth/refresh", "POST", oldRefresh),
    ]);
    refreshAttempts.sort((a, b) => a.status - b.status);
    const rotated = await expectStatus(refreshAttempts[0], 200);
    await expectStatus(refreshAttempts[1], 401);
    await expectStatus(await server.request("/auth/logout", "POST", { refreshToken: rotated.refreshToken }), 204);
    await expectStatus(await server.request("/auth/refresh", "POST", { refreshToken: rotated.refreshToken }), 401);

    await expectStatus(await server.request("/auth/register", "POST", admin), 201);
    await database.user.update({ where: { email: admin.email }, data: { role: "ADMIN" } });
    const adminTokens = await expectStatus(await server.request("/auth/login", "POST", admin), 200);
    server.access = adminTokens.accessToken;
    await expectStatus(await server.request("", "POST", { ...input, title: " " }), 400);
    await expectStatus(await server.request("", "POST", { ...input, id: "client-id" }), 400);
    assert.deepEqual(await expectStatus(await server.request("", "POST", "{"), 400), { error: "Malformed JSON" });

    const created = await expectStatus(await server.request("", "POST", input), 201);
    id = created.id;
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.deepEqual(created, { ...input, title: "Dune", id });
    const second = await expectStatus(await server.request("", "POST", { ...input, title: "Dune Messiah" }), 201);
    secondId = second.id;
    const listed = await expectStatus(await server.request(""), 200);
    assert.deepEqual(listed.filter((book) => [id, secondId].includes(book.id)), [created, second]);
    assert.deepEqual(await expectStatus(await server.request("/" + id), 200), created);

    await expectStatus(await server.request("/" + id, "PATCH", {}), 400);
    await expectStatus(await server.request("/" + id, "PATCH", { available: "false" }), 400);
    const updated = await expectStatus(await server.request("/" + id, "PATCH", { available: false }), 200);
    assert.deepEqual(updated, { ...created, available: false });

    await expectStatus(await server.request("/" + id, "GET", undefined, userTokens.accessToken), 200);
    await server.stop();
    server = await startServer();
    server.access = adminTokens.accessToken;
    await expectStatus(await server.request("/auth/refresh", "POST", { refreshToken: adminTokens.refreshToken }), 200);
    assert.deepEqual(await expectStatus(await server.request("/" + id), 200), updated);

    assert.equal(await expectStatus(await server.request("/" + id, "DELETE"), 204), "");
    const missing = { error: "Book not found" };
    assert.deepEqual(await expectStatus(await server.request("/" + id), 404), missing);
    assert.deepEqual(await expectStatus(await server.request("/not-a-real-id", "PATCH", { available: true }), 404), missing);
    assert.deepEqual(await expectStatus(await server.request("/" + id, "DELETE"), 404), missing);
  } finally {
    await Promise.all([id, secondId].filter(Boolean).map((bookId) => server.request("/" + bookId, "DELETE")));
    await server.stop();
    await database.user.deleteMany({ where: { email: { in: [user.email, admin.email] } } });
    await database.$disconnect();
  }
});
