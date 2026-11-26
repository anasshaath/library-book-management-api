# Library Book Management API

An Express 5 and TypeScript REST API for managing library books. The Session 6 upgrade stores books in PostgreSQL through Prisma ORM 7, so data survives an API restart.

## Setup (PowerShell)

Use Node.js 24 and a running PostgreSQL server. Create an empty database named `library_books` (for example, run `CREATE DATABASE library_books;` in pgAdmin while connected to the `postgres` database).

```powershell
cd "C:\Users\pc world\Documents\Codex\backend\library-book-management-api"
npm ci
Copy-Item .env.example .env
notepad .env
npx prisma migrate deploy
npm run dev
```

Set the real database credentials in `.env` before running the migration. URL-encode special characters in the password. `npm ci` generates the Prisma Client. The initial migration creates the `Book` table. Its internal sequence preserves insertion order and is omitted from API responses.

The server defaults to `http://localhost:3000`. Use `npm run build` to compile to `dist`, then `npm start` to run the compiled app.

## Exact Postman examples

For each request with JSON, select **Body** > **raw** > **JSON**.

### Create

`POST http://localhost:3000/api/books`

```json
{"title":"The Left Hand of Darkness","author":"Ursula K. Le Guin","genre":"Science fiction","available":true}
```

Expected: `201 Created`, including a server-generated `id`.

### List

`GET http://localhost:3000/api/books`

No body. Expected: `200 OK` and an array.

### Read one

`GET http://localhost:3000/api/books/<id>`

Replace `<id>` with the `id` from Create. Expected: `200 OK`.

### Update

`PATCH http://localhost:3000/api/books/<id>`

```json
{"available":false,"genre":"Speculative fiction"}
```

Expected: `200 OK`. Only supplied fields change.

### Delete

`DELETE http://localhost:3000/api/books/<id>`

No body. Expected: `204 No Content`.

### Error requests

Invalid input: `POST http://localhost:3000/api/books`

```json
{"title":"","author":"Octavia Butler","genre":"Science fiction","available":true}
```

Expected: `400 Bad Request`.

Missing book: `GET http://localhost:3000/api/books/not-a-real-id`

Expected: `404 Not Found`.

## Verification

Use a separate empty PostgreSQL database named `library_books_test`. Set the following values for the current PowerShell session and replace the placeholder with your local credentials.

```powershell
$env:TEST_DATABASE_URL = "postgresql://postgres:YOUR_PASSWORD@localhost:5432/library_books_test?schema=public"
$env:DATABASE_URL = $env:TEST_DATABASE_URL
npx prisma migrate deploy
npx prisma migrate status
Remove-Item Env:DATABASE_URL
npm run typecheck
npm run build
npm test
```

Verified against a dedicated PostgreSQL 18 test instance with Node.js 26.13.0. `npm ci` completed successfully. The migration applied successfully and `prisma migrate status` reported the database was up to date. Type checking and the build passed. The HTTP integration test covered all five book endpoints, invalid inputs, malformed JSON, missing records, creation order and persistence. It updated a book, stopped the API process, started a new one, and fetched the updated record by the same UUID.

## AI assistance

Codex implemented the Prisma migration and asynchronous CRUD changes on top of the Session 4 project. It drafted this documentation and wrote and ran the PostgreSQL integration test. The verification above records the checks actually run.
