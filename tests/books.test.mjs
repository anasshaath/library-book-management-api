import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { test } from "node:test";
import "dotenv/config";

const databaseUrl = process.env.TEST_DATABASE_URL;
assert.ok(databaseUrl, "Set TEST_DATABASE_URL to a migrated test database");

async function startServer() {
  const script = `
    import { app } from "./dist/app.js";
    const server = app.listen(0, "127.0.0.1", () =>
      process.send(server.address().port)
    );
  `;
  const child = fork("-e", [script], {
    execArgv: ["--input-type=module"],
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });
  const baseUrl = await Promise.race([
    once(child, "message").then(([port]) => `http://127.0.0.1:${port}/api/books`),
    once(child, "exit").then(([code]) => { throw new Error(`Server exited: ${code}`); }),
  ]);
  return {
    request(path, method = "GET", body) {
      return fetch(baseUrl + path, {
        method,
        headers: { "Content-Type": "application/json" },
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
  try {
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

    await server.stop();
    server = await startServer();
    assert.deepEqual(await expectStatus(await server.request("/" + id), 200), updated);

    assert.equal(await expectStatus(await server.request("/" + id, "DELETE"), 204), "");
    const missing = { error: "Book not found" };
    assert.deepEqual(await expectStatus(await server.request("/" + id), 404), missing);
    assert.deepEqual(await expectStatus(await server.request("/not-a-real-id", "PATCH", { available: true }), 404), missing);
    assert.deepEqual(await expectStatus(await server.request("/" + id, "DELETE"), 404), missing);
  } finally {
    await Promise.all([id, secondId].filter(Boolean).map((bookId) => server.request("/" + bookId, "DELETE")));
    await server.stop();
  }
});
