# Library Book Management API

An Express 5 and TypeScript REST API for managing library books. The Session 6 upgrade stores books in PostgreSQL through Prisma ORM 7, so data survives an API restart. Session 7 adds authentication and role-based access to the existing book endpoints.

## Setup (PowerShell)

Use Node.js 24 and a running PostgreSQL server. Create an empty database named `library_books` (for example, run `CREATE DATABASE library_books;` in pgAdmin while connected to the `postgres` database).

```powershell
cd "C:\Users\pc world\Documents\Codex\backend\library-book-management-api"
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
node -e "for (const name of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) console.log(name + '=' + require('node:crypto').randomBytes(32).toString('hex'))"
notepad .env
npx prisma migrate deploy
npm run dev
```

Set the real database credentials in `.env` and paste the two distinct generated JWT secrets before starting the API. URL-encode special characters in the password. `npm ci` generates the Prisma Client. The initial migration creates the `Book` table. Its internal sequence preserves insertion order and is omitted from API responses.

The server defaults to `http://localhost:3000`. Use `npm run build` to compile to `dist`, then `npm start` to run the compiled app.

## Authentication and permissions

| Action | Guest | USER | ADMIN |
| --- | --- | --- | --- |
| List books and fetch details | 401 | Allowed | Allowed |
| Add, update or delete a book | 401 | 403 | Allowed |

| Method and path | JSON body | Success |
| --- | --- | --- |
| `POST /api/auth/register` | `{"email":"reader@example.test","password":"replace-with-a-long-password"}` | 201 with public user fields |
| `POST /api/auth/login` | Same email and password | 200 with `accessToken` and `refreshToken` |
| `POST /api/auth/refresh` | `{"refreshToken":"<latest refresh token>"}` | 200 with a replacement pair |
| `POST /api/auth/logout` | `{"refreshToken":"<latest refresh token>"}` | 204 |

Registration assigns `USER`. Register a separate account for admin access and run
`npm run admin:promote -- admin@example.test` from a trusted terminal with database access.

Passwords use salted scrypt. Access JWTs expire after 15 minutes. Refresh JWTs
expire after seven days and rotate on successful refresh. PostgreSQL stores
the active refresh token ID and expiry. Logout revokes the matching refresh
session. An issued access token can still work until it expires. Use HTTPS when
serving the API outside local development.

## Postman

Import `library-api.session-7.postman_collection.json`. Set credentials in the
collection variables locally. Run Register, then Login, and use the saved tokens
for book requests and Refresh. For CRUD writes, log in as the promoted admin.
Logout clears the collection's saved tokens. Keep real credentials and tokens
out of shared exports.

## Book request examples

For book requests, send `Authorization: Bearer <accessToken>`. For JSON bodies, select **Body** > **raw** > **JSON**.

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

The PostgreSQL integration test covers registration, password storage, login,
token separation, concurrent refresh rotation, logout, guest and role access,
and the existing book CRUD, validation, order and restart persistence.

## AI assistance

Codex implemented the Session 7 migration, authentication, authorization,
integration checks, README updates and Postman collection on top of Session 6.
