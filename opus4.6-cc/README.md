# Bun REST API

A minimal REST API for user authentication and post management, built with Bun, TypeScript, Prisma, PostgreSQL, and Redis. The project includes database seeding (10k users) and a sequential benchmark suite that measures endpoint performance with and without cache.

## Tech Stack

| Technology | Version | Role |
|---|---|---|
| Bun | 1.3.9+ | Runtime and package manager |
| TypeScript | 5.9 | Type safety |
| Prisma | 6.19 | ORM and migrations |
| PostgreSQL | 16 (Alpine) | Primary database |
| Redis | 7 (Alpine) | Response caching |
| Docker Compose | v2 | Container orchestration |

## Architecture

### Project Structure

```
.
├── src/
│   ├── index.ts          # Server, router, auth middleware, all route handlers
│   └── redis.ts          # Redis client with get/set/del helpers
├── prisma/
│   ├── schema.prisma     # User and Post models
│   ├── seed.ts           # Generates 10k users with 1-5 posts each
│   └── migrations/
│       └── 0_init/       # Initial migration SQL
├── scripts/
│   └── benchmark.ts      # Sequential benchmark, outputs result.md
├── Dockerfile            # Multi-stage build for Bun
├── docker-compose.yml    # API + PostgreSQL + Redis
├── .env.example          # Environment variable reference
├── result.md             # Auto-generated benchmark results
├── package.json
└── tsconfig.json
```

### Request Lifecycle

```
Client Request
  │
  ▼
Bun.serve() fetch handler
  │
  ├─ matchRoute() ─── iterates registered routes, matches method + URLPattern
  │                    returns handler + extracted params (e.g. :id)
  │
  ├─ (if no match) ──► 404 Not Found
  │
  ▼
Route Handler
  │
  ├─ (if protected) ── auth() wrapper extracts JWT from Authorization header
  │                    verifies token, extracts userId
  │                    rejects with 401 if invalid
  │
  ├─ (GET endpoints) ── check Redis cache first
  │                      on hit: return cached JSON directly
  │                      on miss: query Prisma → store in Redis (60s TTL) → return
  │
  ├─ (write endpoints) ── execute Prisma mutation → invalidate relevant Redis keys → return
  │
  ▼
JSON Response (with appropriate status code)
```

### Docker Service Topology

```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│   API (:3000)│────►│ PostgreSQL   │     │ Redis (:6379)│
│   Bun.serve  │     │  (:5432)     │     │              │
│              │────►│              │     │              │
│              │────────────────────────►│              │
└──────────────┘     └──────────────┘     └──────────────┘
```

Inside Docker, services communicate via internal hostnames (`db`, `redis`) on default ports. The host machine accesses them through mapped ports. The API container runs migrations on startup before starting the server.

## Technical Decisions

> **Decision:** Bun as the runtime instead of Node.js
> **Why:** Bun natively runs TypeScript without a compilation step, which removes the need for `ts-node`, `tsx`, or a build pipeline. It also includes a built-in HTTP server (`Bun.serve()`), a package manager, and a test runner. For a small project like this, that means fewer moving parts. The `Bun.serve()` API is built on top of `uWebSockets`, which provides high throughput for a single-file server. The tradeoff is a smaller ecosystem and occasional missing Web APIs (e.g., `URLPattern` was unavailable in Bun 1.3.1 and required upgrading to 1.3.9).

> **Decision:** Manual router with `URLPattern` instead of a framework like Hono or Express
> **Why:** The API has exactly 7 routes. A framework would add a dependency, its own middleware conventions, and request/response abstractions on top of the standard Web `Request`/`Response` that Bun already uses. `URLPattern` is a Web Platform API that handles path matching and parameter extraction natively (e.g., `/posts/:id` extracts `id`), which is all the routing logic this project needs. The `addRoute`/`matchRoute` pattern is ~20 lines of code. A framework would be justified if we needed complex middleware chaining, validation, or content negotiation — none of which apply here.

> **Decision:** Prisma as the ORM
> **Why:** Prisma provides a type-safe query API generated directly from the schema file, which means `prisma.post.findMany({ where: { authorId } })` is fully typed without manual interface definitions. The schema file also serves as the single source of truth for the database structure. The main tradeoff is performance: Prisma adds overhead per query compared to raw SQL or lighter query builders like Drizzle. The benchmark shows this is measurable — `POST /posts` averages 4ms per request, most of which is Prisma + PostgreSQL round-trip. For this project's scale, the developer experience gain outweighs the performance cost.

> **Decision:** PostgreSQL over SQLite or MySQL
> **Why:** PostgreSQL was chosen because it's the production standard for most web applications and Prisma's best-supported database. SQLite would be simpler for local development but doesn't run well in a multi-container Docker setup (it's a file-based database, which creates volume and concurrency complications). MySQL would work equally well for this use case, but PostgreSQL's CUID-compatible indexing and JSON support make it a safer default.

> **Decision:** Redis for caching with a 60-second TTL
> **Why:** The read endpoints (`GET /posts` and `GET /posts/:id`) hit PostgreSQL on every request without caching. With 10,000 users and ~30,000 posts, these queries are fast individually but add up under load. Redis provides sub-millisecond reads for cached responses. The 60-second TTL was chosen as a balance: short enough that stale data resolves itself quickly, long enough that repeated reads within a user session are served from cache. The benchmark confirms this — `GET /posts` goes from 0.72ms (cold, first request hits DB and populates cache) to 0.63ms (warm, all from Redis), and `GET /posts/:id` achieves 1,682 req/s on warm cache.

> **Decision:** Explicit cache invalidation on writes instead of relying on TTL expiry alone
> **Why:** When a user creates, updates, or deletes a post, the cached post list (`posts:user:{userId}`) and individual post cache (`post:{id}`) are immediately deleted. This ensures the next read returns fresh data. Relying only on TTL would mean a user could create a post and not see it in their list for up to 60 seconds, which is a poor experience. The invalidation is targeted — only the affected user's list cache and the specific post cache are cleared, not the entire cache.

> **Decision:** JWT for authentication instead of server-side sessions
> **Why:** JWT is stateless — the server doesn't need to store or look up session data on every request. This keeps the auth middleware simple: extract the token, verify the signature, read the `userId` from the payload. No Redis or database lookup required for authentication. The tradeoff is that tokens can't be revoked before expiry (7 days in this case). For a production system, you'd add refresh tokens and a token blacklist. For this project, the simplicity of stateless auth is the right fit.

> **Decision:** bcryptjs for password hashing
> **Why:** bcryptjs is a pure JavaScript implementation of bcrypt that works across all runtimes without native compilation. The native `bcrypt` package requires `node-gyp` and a C++ compiler, which complicates Docker builds and cross-platform development. The cost factor is set to 10 (the default), which produces ~60ms per hash — this is intentional. The benchmark confirms it: `POST /auth/login` averages 59.99ms per request, almost entirely spent on `bcrypt.compare()`. This is a feature, not a bug — it makes brute-force attacks computationally expensive.

> **Decision:** Single-file API (`src/index.ts`) instead of splitting into controller/service/route files
> **Why:** The entire API is 217 lines. Splitting it into `routes/auth.ts`, `routes/posts.ts`, `controllers/`, `middleware/`, etc. would create 5-6 files with 30-40 lines each, adding import boilerplate and making the request flow harder to trace. The only extraction is `src/redis.ts` (19 lines), which is separated because it's a reusable utility with its own connection lifecycle. When the API grows beyond ~500 lines or needs multiple developers working in parallel, file splitting becomes worthwhile.

> **Decision:** `createManyAndReturn` with batch inserts of 500 for the seed script
> **Why:** Inserting 10,000 users one at a time with `prisma.user.create()` would make 10,000 individual `INSERT` statements. `createMany` batches these into fewer round-trips. The batch size of 500 is a pragmatic choice: large enough to reduce round-trips (20 batches instead of 10,000), small enough to avoid PostgreSQL parameter limits (each user has 3 fields, so 500 users = 1,500 parameters, well under the ~32,767 limit). `createManyAndReturn` is used specifically because we need the generated `id` values back to create the associated posts.

> **Decision:** A single shared bcrypt hash for all seeded users
> **Why:** Hashing 10,000 passwords with bcrypt at cost factor 10 would take ~10 minutes (60ms × 10,000). Since the seed data is only for testing and all users share the same password (`password123`), computing the hash once and reusing it reduces seed time to under 30 seconds.

> **Decision:** Sequential benchmarking instead of concurrent
> **Why:** Concurrent benchmarking (e.g., 50 requests in parallel) measures throughput under contention, which is useful but harder to reason about. Sequential benchmarking isolates per-request latency: each request starts only after the previous one completes, so the numbers reflect actual handler execution time without queuing effects. This makes it easier to compare endpoints (e.g., "login is 100x slower than a cached GET") and to see the exact impact of Redis caching. A production load test would use concurrent requests, but for profiling individual endpoint performance, sequential is more informative.

> **Decision:** `performance.now()` for timing instead of `Bun.nanoseconds()`
> **Why:** `performance.now()` returns milliseconds with sub-millisecond precision, which is the natural unit for HTTP latency. Using `Bun.nanoseconds()` would require dividing by 1,000,000 everywhere. Both have sufficient precision for this use case.

> **Decision:** CUIDs for primary keys instead of auto-incrementing integers or UUIDs
> **Why:** CUIDs are sortable by creation time (unlike UUIDv4), URL-safe, and don't leak information about record count (unlike sequential integers). Prisma's `@default(cuid())` generates them at the application level, which means they work regardless of the database engine.

> **Decision:** Multi-stage Dockerfile
> **Why:** The install stage copies only `package.json`, `bun.lock`, and `prisma/`, runs `bun install`, and generates the Prisma client. The release stage copies the installed `node_modules` and source code. This means Docker layer caching works effectively — if only source code changes, the dependency installation layer is reused, cutting build times significantly.

## Setup & Usage

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) and Docker Compose v2
- [Bun](https://bun.sh/) 1.3.9+ (for local development, seeding, and benchmarking)

### Quick Start (Docker only)

```bash
docker compose up --build
```

The API will be available at `http://localhost:3000` (or the mapped port in your `docker-compose.yml`).

### Local Development

1. Copy and configure environment variables:

```bash
cp .env.example .env
```

2. Start PostgreSQL and Redis:

```bash
docker compose up db redis -d
```

3. Install dependencies and apply the schema:

```bash
bun install
bunx prisma generate
bunx prisma db push
```

4. Start the development server (with file watching):

```bash
bun run dev
```

### Seeding the Database

Populates the database with 10,000 users and ~30,000 posts:

```bash
bun prisma/seed.ts
```

All seeded users have the password `password123`.

### Running Benchmarks

With the API server running:

```bash
bun scripts/benchmark.ts
```

Or with a custom API URL:

```bash
API_URL=http://localhost:3002 bun scripts/benchmark.ts
```

Results are printed to stdout and written to `result.md`.

### Environment Variables

| Variable | Description | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:postgres@localhost:5432/app` |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379` |
| `JWT_SECRET` | Secret key for signing JWT tokens | `changeme` |
| `PORT` | HTTP server port | `3000` |
| `API_URL` | Base URL for benchmark script | `http://localhost:3000` |

## API Reference

### Auth

#### `POST /auth/register`

Register a new user.

- **Auth required:** No

**Request body:**
```json
{
  "email": "user@example.com",
  "name": "John Doe",
  "password": "123456"
}
```

**Response (201):**
```json
{
  "id": "clx1abc...",
  "email": "user@example.com",
  "name": "John Doe",
  "createdAt": "2026-02-13T20:00:00.000Z"
}
```

**Errors:** `400` missing fields, `409` email already registered.

---

#### `POST /auth/login`

Authenticate and receive a JWT token.

- **Auth required:** No

**Request body:**
```json
{
  "email": "user@example.com",
  "password": "123456"
}
```

**Response (200):**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIs..."
}
```

**Errors:** `400` missing fields, `401` invalid credentials.

---

### Posts

All post endpoints require the `Authorization: Bearer <token>` header.

#### `GET /posts`

List all posts by the authenticated user, ordered by creation date (newest first).

**Response (200):**
```json
[
  {
    "id": "clx1abc...",
    "title": "My Post",
    "content": "Hello world",
    "published": false,
    "authorId": "clx1def...",
    "createdAt": "2026-02-13T20:00:00.000Z",
    "updatedAt": "2026-02-13T20:00:00.000Z"
  }
]
```

**Cache:** Cached for 60 seconds per user. Invalidated on post creation.

---

#### `GET /posts/:id`

Get a single post by ID. Returns 403 if the post belongs to another user.

**Response (200):**
```json
{
  "id": "clx1abc...",
  "title": "My Post",
  "content": "Hello world",
  "published": false,
  "authorId": "clx1def...",
  "createdAt": "2026-02-13T20:00:00.000Z",
  "updatedAt": "2026-02-13T20:00:00.000Z"
}
```

**Cache:** Cached for 60 seconds per post. Invalidated on update or delete.

**Errors:** `401` unauthorized, `403` not your post, `404` post not found.

---

#### `POST /posts`

Create a new post for the authenticated user.

**Request body:**
```json
{
  "title": "My Post",
  "content": "Hello world",
  "published": true
}
```

`published` defaults to `false` if omitted.

**Response (201):** The created post object.

**Errors:** `400` missing title or content, `401` unauthorized.

---

#### `PUT /posts/:id`

Update a post. Only the fields provided in the body are updated.

**Request body (all fields optional):**
```json
{
  "title": "Updated Title",
  "content": "Updated content",
  "published": true
}
```

**Response (200):** The updated post object.

**Errors:** `400` invalid body, `401` unauthorized, `403` not your post, `404` post not found.

---

#### `DELETE /posts/:id`

Delete a post.

**Response (200):**
```json
{
  "message": "Post deleted"
}
```

**Errors:** `401` unauthorized, `403` not your post, `404` post not found.

## Benchmark Results

Results from running the benchmark against a local Docker environment with 10,000 seeded users and ~30,000 posts.

| Endpoint | Requests | Total (ms) | Avg (ms) | Min (ms) | Max (ms) | Req/s |
|---|---|---|---|---|---|---|
| POST /auth/login | 500 | 29,993 | 59.99 | 56.21 | 71.72 | 16.67 |
| GET /posts (cold) | 500 | 359.25 | 0.72 | 0.56 | 16.50 | 1,391.81 |
| GET /posts (warm) | 500 | 316.81 | 0.63 | 0.53 | 2.26 | 1,578.22 |
| POST /posts | 200 | 811.50 | 4.06 | 2.46 | 15.94 | 246.46 |
| GET /posts/:id | 500 | 297.15 | 0.59 | 0.53 | 2.87 | 1,682.67 |

### Interpretation

**Login is the slowest endpoint by design.** At ~60ms per request, almost the entire time is spent in `bcrypt.compare()` with cost factor 10. This is intentional — it makes brute-force attacks expensive. In production, this would be complemented by rate limiting.

**Redis caching provides a measurable improvement.** `GET /posts` goes from 0.72ms (cold — first request in the batch populates the cache, subsequent requests serve from Redis) to 0.63ms (warm — fully cached). The cold run's first request hits PostgreSQL, which explains the higher max latency (16.5ms vs 2.26ms). The improvement is modest in absolute terms because this user only has a few posts — the difference would be more dramatic with larger result sets.

**Single-post reads are the fastest endpoint** at 0.59ms average and 1,682 req/s. After the first request populates the cache, every subsequent read is a Redis `GET` + JSON parse, bypassing PostgreSQL entirely.

**Post creation averages 4ms**, which includes a Prisma `INSERT`, a Redis `DEL` for cache invalidation, and JSON serialization. The 15.94ms max suggests occasional PostgreSQL write contention or connection pool warmup.

## Possible Improvements

1. **Rate limiting** — The login endpoint processes bcrypt on every request. Without rate limiting, it's vulnerable to credential stuffing. A token bucket per IP in Redis would address this.

2. **Refresh tokens** — The current JWT has a 7-day expiry with no revocation mechanism. A short-lived access token (15 min) paired with a longer-lived refresh token stored in the database would allow token revocation.

3. **Pagination** — `GET /posts` returns all posts for a user. With hundreds of posts, this becomes slow and wastes bandwidth. Cursor-based pagination (using `createdAt` + `id`) would be more efficient than offset-based.

4. **Input validation** — The API checks for field presence but doesn't validate format (email regex, password minimum length, title max length). A library like Zod would add schema validation without much overhead.

5. **Structured logging** — The server uses `console.log` and `console.error`. A structured logger (e.g., pino) with JSON output would make logs parseable by monitoring tools.

6. **Tests** — There are no automated tests. Integration tests against the actual API (using Bun's built-in test runner) would cover the auth flow, CRUD operations, cache behavior, and authorization checks.

7. **Graceful shutdown** — The server doesn't handle `SIGTERM`. In a container orchestration environment, this means in-flight requests get dropped during deployments. Adding a shutdown handler that stops accepting new connections and drains existing ones would fix this.

8. **Connection pooling configuration** — Prisma's default connection pool is unconfigured. In production, tuning `connection_limit` in the DATABASE_URL and setting Prisma's pool size to match would prevent connection exhaustion under load.

9. **CORS headers** — The API doesn't set CORS headers, so it can't be called from a browser on a different origin. Adding configurable CORS middleware would be needed for any frontend integration.

10. **CI/CD pipeline** — Type checking (`tsc --noEmit`), linting, and tests should run on every push. The Docker build can be pushed to a container registry and deployed automatically.
