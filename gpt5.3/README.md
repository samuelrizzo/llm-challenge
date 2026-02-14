# Bun + Prisma REST API

A minimal REST API built with Bun, TypeScript, Prisma, PostgreSQL, and Redis.

Opencode session: https://opncd.ai/share/Af8INDub

The project demonstrates a clean baseline for:

- JWT-based authentication
- User-scoped post CRUD
- Read-through caching with Redis
- High-volume database seeding
- Repeatable single-thread benchmark runs

## 1. Project Overview

This repository is a reference implementation of a simple API service with realistic backend concerns (auth, persistence, caching, seeding, and performance measurement) while intentionally avoiding framework-heavy abstractions.

### Tech Stack

| Layer            | Choice            | Version/Source                                   |
| ---------------- | ----------------- | ------------------------------------------------ |
| Runtime          | Bun               | `oven/bun:1.2` in Docker, Bun 1.3.x used locally |
| Language         | TypeScript        | `^5.7.3`                                         |
| HTTP server      | Bun native server | `Bun.serve()`                                    |
| ORM              | Prisma            | `^6.4.1` (`@prisma/client`, `prisma`)            |
| Database         | PostgreSQL        | `postgres:16-alpine`                             |
| Cache            | Redis             | `redis:7-alpine`, `ioredis ^5.7.0`               |
| Auth             | JSON Web Tokens   | `jsonwebtoken ^9.0.2`                            |
| Password hashing | bcrypt via Bun    | `Bun.password.hash/verify`                       |
| Seeding data     | Faker             | `@faker-js/faker ^9.9.0`                         |

## 2. Architecture

### Folder Structure

```text
.
├── .env.example
├── docker-compose.yml
├── Dockerfile
├── package.json
├── prisma
│   ├── schema.prisma
│   └── seed.ts
├── scripts
│   └── benchmark.ts
├── src
│   ├── index.ts
│   └── redis.ts
├── result.md
└── tsconfig.json
```

### Request Lifecycle

1. Request arrives at `Bun.serve()` in `src/index.ts`.
2. A manual method/path router resolves endpoint handlers.
3. For `/posts` routes, token extraction/verification is applied:
   - `Authorization: Bearer <token>` is parsed.
   - JWT is verified using `JWT_SECRET`.
   - `userId` is extracted from the payload.
4. Handler executes business logic:
   - Reads may check Redis first (`redisGetJson`).
   - On cache miss, Prisma queries PostgreSQL.
   - Writes go to PostgreSQL first, then invalidate cache keys (`redisDel`).
5. Response is returned with explicit status codes and JSON payloads.

### Docker Service Connectivity

- `api` container talks to `db` and `redis` via Docker network service names:
  - DB: `postgresql://postgres:postgres@db:5432/<db>?schema=public`
  - Redis: `redis://redis:6379`
- Host ports are mapped for local tooling access:
  - API: `3000:3000`
  - PostgreSQL: currently `5433:5432`
  - Redis: currently `6380:6379`

## 3. Technical Decisions

### Runtime and HTTP Layer

> **Decision:** Use Bun instead of Node.js.
>
> **Why:** The project goals include minimal setup and high iteration speed. Bun gives a single runtime for server execution, dependency install, and script execution (`bun`, `bunx`) with lower startup overhead. For this small service, Bun reduces toolchain complexity. Rejected: Node.js + npm/pnpm + separate tooling because it adds more moving parts without clear value for this scope.

> **Decision:** Use `Bun.serve()` with a manual router instead of Express/Hono/Fastify.
>
> **Why:** The API surface is small and fixed (2 auth routes + 5 post routes). A simple `if`-based router keeps control flow explicit and avoids framework abstractions. This makes the request path easier to audit during benchmarking and cache integration. Rejected: framework adoption, because middleware/plugin systems would add indirection for a project that intentionally optimizes for minimalism and readability.

### Data and Persistence

> **Decision:** Use Prisma as ORM.
>
> **Why:** Prisma provides type-safe model access, schema-driven development, and straightforward `createMany` support used heavily in seeding. It is a good balance between raw SQL and heavier enterprise ORMs. Tradeoff: less control than handwritten SQL in hot paths and occasional generator/runtime constraints (for example OpenSSL notices in slim containers). Rejected: raw SQL-only approach due to increased boilerplate for CRUD and schema evolution.

> **Decision:** Use PostgreSQL as primary database.
>
> **Why:** Strong relational guarantees are useful for `User` → `Post` ownership rules and referential integrity (`onDelete: Cascade`). PostgreSQL is stable, well-supported by Prisma, and familiar in Dockerized local environments. Rejected: SQLite (not representative for multi-container runtime and concurrency) and NoSQL options (unnecessary for relational ownership model).

### Auth and Security

> **Decision:** Use JWT access tokens instead of server sessions.
>
> **Why:** The API is stateless and does not require server-side session storage. JWTs simplify horizontal scaling and fit the Bearer header model for API clients. Tradeoff: token revocation is harder without extra state (blacklists/rotation tables). Rejected: cookie/session strategy because it introduces session store management not required for this exercise.

> **Decision:** Use bcrypt hashing via Bun password API.
>
> **Why:** Passwords must not be stored in plaintext. bcrypt is battle-tested, and Bun provides native hashing/verify APIs with bcrypt support, keeping dependencies low. Tradeoff: slower than weaker hashes by design; login benchmark reflects this cost. Rejected: fast hashes (e.g., SHA-family) because they are inappropriate for password storage.

### Caching

> **Decision:** Introduce Redis read-through caching for `GET /posts` and `GET /posts/:id` only.
>
> **Why:** These are repeated read endpoints and benefit immediately from short-lived cache without changing write semantics. Restricting cache to read endpoints keeps invalidation scope small. Rejected: caching auth or write endpoints because correctness complexity rises with little benefit.

> **Decision:** TTL set to 60 seconds.
>
> **Why:** 60s is short enough to avoid long-lived staleness and long enough to absorb repeated read bursts during benchmarks. It is a pragmatic default for this demo. Rejected: very long TTLs (stale data risk) and near-zero TTLs (negligible hit rate).

> **Decision:** Explicit key invalidation on writes.
>
> **Why:**
>
> - `POST /posts`: invalidate `posts:user:{userId}` (list changed)
> - `PUT /posts/:id`: invalidate both list and item keys
> - `DELETE /posts/:id`: invalidate both list and item keys
>
> This keeps cache coherence deterministic without introducing pub/sub or tag systems. Rejected: lazy-only expiration because users could see stale writes for the full TTL.

### Seed and Benchmarking

> **Decision:** Seed with `createMany()` and batching.
>
> **Why:** Inserting 10,000 users and ~30k posts one-by-one would be slow. `createMany` significantly reduces query overhead, and batching prevents oversized payloads. A shared bcrypt hash is reused for all seeded users to keep seed runtime practical while preserving hashed storage. Rejected: per-user hash generation during seed because it materially slows dataset creation with no benchmark value.

> **Decision:** Benchmark scenarios sequentially (no concurrency).
>
> **Why:** Sequential runs produce stable, comparable per-request latency and make cache effects easier to isolate (cold vs warm). Rejected: concurrent load generation because it introduces queueing/contention artifacts that obscure baseline endpoint behavior for this stage.

### Code Organization and Error Handling

> **Decision:** Keep a flat, small file layout (`src/index.ts`, `src/redis.ts`, script files).
>
> **Why:** For this size, splitting into controllers/services/repositories would add ceremony. Flat structure keeps navigation fast for first-time readers.

> **Decision:** Return explicit HTTP status codes with small JSON errors.
>
> **Why:** The API intentionally maps common failure classes directly (`400`, `401`, `403`, `404`, `409`, `500`) so client behavior is predictable. Rejected: generic `500` fallback for all errors.

> **Decision:** Environment-based configuration via `.env` and `.env.example`.
>
> **Why:** Secrets and host-specific URLs should not be hardcoded. The compose file can override container-internal URLs while local scripts use host URLs, supporting both execution modes cleanly.

## 4. Setup & Usage

### Prerequisites

- Bun
- Docker + Docker Compose

### 4.1 Configure Environment

Create `.env` from template:

```bash
cp .env.example .env
```

### 4.2 Start Services

```bash
docker compose up -d --build
```

Confirm status:

```bash
docker compose ps
```

### 4.3 Generate Prisma Client and Sync Schema

```bash
bunx prisma generate
bunx prisma db push
```

### 4.4 Run API Locally (Optional)

If you want to run the API process outside Docker:

```bash
bun run src/index.ts
```

### 4.5 Seed Database

```bash
bun prisma/seed.ts
```

or

```bash
bun run seed
```

### 4.6 Run Benchmark

```bash
bun scripts/benchmark.ts
```

or

```bash
bun run benchmark
```

This generates `result.md` in the project root.

### Environment Variables

| Variable        | Description                                      | Example / Default                                                 |
| --------------- | ------------------------------------------------ | ----------------------------------------------------------------- |
| `DATABASE_URL`  | PostgreSQL connection URL used by Prisma         | `postgresql://postgres:postgres@localhost:5432/app?schema=public` |
| `JWT_SECRET`    | Key used to sign and verify JWTs                 | `change-me`                                                       |
| `REDIS_URL`     | Redis connection URL used by cache utility       | `redis://localhost:6379`                                          |
| `PORT`          | API listen port                                  | `3000`                                                            |
| `API_URL`       | Benchmark target base URL                        | `http://localhost:3000`                                           |
| `SEED_PASSWORD` | Password used by benchmark to login seeded users | `password123`                                                     |

## 5. API Reference

Base URL: `http://localhost:3000`

### Auth Endpoints

#### `POST /auth/register`

- Auth required: **No**
- Request body:

```json
{
  "email": "alice@example.com",
  "name": "Alice Doe",
  "password": "secret123"
}
```

- Success response (`201`):

```json
{
  "id": 1,
  "email": "alice@example.com",
  "name": "Alice Doe",
  "createdAt": "2026-02-14T00:00:00.000Z",
  "updatedAt": "2026-02-14T00:00:00.000Z"
}
```

- Common errors: `400`, `409`

#### `POST /auth/login`

- Auth required: **No**
- Request body:

```json
{
  "email": "alice@example.com",
  "password": "secret123"
}
```

- Success response (`200`):

```json
{
  "token": "<jwt>"
}
```

- Common errors: `400`, `401`

### Posts Endpoints

All routes below require:

```http
Authorization: Bearer <jwt>
```

#### `GET /posts`

- Auth required: **Yes**
- Request body: none
- Success response (`200`):

```json
[
  {
    "id": 10,
    "title": "Hello",
    "content": "World",
    "published": false,
    "authorId": 1,
    "createdAt": "2026-02-14T00:00:00.000Z",
    "updatedAt": "2026-02-14T00:00:00.000Z"
  }
]
```

- Cached: yes (`posts:user:{userId}`, 60s)
- Common errors: `401`

#### `GET /posts/:id`

- Auth required: **Yes**
- Request body: none
- Success response (`200`):

```json
{
  "id": 10,
  "title": "Hello",
  "content": "World",
  "published": false,
  "authorId": 1,
  "createdAt": "2026-02-14T00:00:00.000Z",
  "updatedAt": "2026-02-14T00:00:00.000Z"
}
```

- Cached: yes (`posts:item:{postId}`, 60s)
- Common errors: `401`, `403`, `404`

#### `POST /posts`

- Auth required: **Yes**
- Request body:

```json
{
  "title": "New post",
  "content": "Content text",
  "published": false
}
```

- Success response (`201`):

```json
{
  "id": 11,
  "title": "New post",
  "content": "Content text",
  "published": false,
  "authorId": 1,
  "createdAt": "2026-02-14T00:00:00.000Z",
  "updatedAt": "2026-02-14T00:00:00.000Z"
}
```

- Cache invalidation: `posts:user:{userId}`
- Common errors: `400`, `401`

#### `PUT /posts/:id`

- Auth required: **Yes**
- Request body (partial fields allowed):

```json
{
  "title": "Updated title",
  "published": true
}
```

- Success response (`200`): updated post object
- Cache invalidation: `posts:user:{userId}`, `posts:item:{postId}`
- Common errors: `400`, `401`, `403`, `404`

#### `DELETE /posts/:id`

- Auth required: **Yes**
- Request body: none
- Success response: `204 No Content`
- Cache invalidation: `posts:user:{userId}`, `posts:item:{postId}`
- Common errors: `401`, `403`, `404`

## 6. Benchmark Results

Latest benchmark output is stored in `result.md`.

Snapshot:

| Endpoint          | Requests | Total (ms) | Avg (ms) | Min (ms) | Max (ms) | Req/s   |
| ----------------- | -------- | ---------- | -------- | -------- | -------- | ------- |
| POST /auth/login  | 500      | 24900.59   | 49.80    | 48.10    | 66.77    | 20.08   |
| GET /posts (cold) | 500      | 457.32     | 0.91     | 0.64     | 18.35    | 1093.33 |
| GET /posts (warm) | 500      | 384.56     | 0.77     | 0.64     | 2.77     | 1300.19 |
| POST /posts       | 200      | 817.65     | 4.09     | 2.35     | 16.12    | 244.60  |
| GET /posts/:id    | 500      | 348.29     | 0.70     | 0.61     | 2.88     | 1435.58 |

Interpretation:

- Login is the slowest path by far because bcrypt verification is intentionally CPU-expensive.
- Read endpoints are very fast; warm `GET /posts` improves over cold due to Redis hits and fewer DB reads.
- `GET /posts/:id` performs best in this run because item-level cache lookups are lightweight.
- Write performance (`POST /posts`) is lower than cached reads, which is expected due to DB writes + invalidation.

## 7. Possible Improvements

If moving this project toward production, the most valuable next steps are:

1. Add refresh token flow with rotation and revocation strategy.
2. Add rate limiting (especially for `/auth/login`) and brute-force protection.
3. Add pagination/filtering for `GET /posts` to avoid unbounded payloads.
4. Introduce structured logging and request correlation IDs.
5. Add automated tests (unit + integration + e2e) and test containers.
6. Add CI/CD pipeline (lint/typecheck/test/build + image scan + deploy).
7. Harden security headers and input validation with schema validation.
8. Add observability (metrics, tracing, error monitoring).
9. Add database migrations workflow (versioned SQL/migrate) instead of only `db push`.
10. Add Redis resilience patterns (timeouts/circuit breaking/fallback metrics).
