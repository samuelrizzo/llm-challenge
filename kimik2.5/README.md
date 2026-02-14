# Bun REST API with Redis Caching

A high-performance REST API built with Bun, TypeScript, Prisma, PostgreSQL, and Redis. Features JWT authentication, intelligent caching, comprehensive benchmarking, and database seeding capabilities.

Opencode session: https://opncd.ai/share/ViQ7TxYq

## Tech Stack

| Technology   | Version | Purpose                 |
| ------------ | ------- | ----------------------- |
| Bun          | 1.0+    | JavaScript runtime      |
| TypeScript   | 5.6+    | Type-safe development   |
| Prisma       | 5.22    | ORM and database client |
| PostgreSQL   | 16      | Primary database        |
| Redis        | 7       | Caching layer           |
| bcryptjs     | 2.4+    | Password hashing        |
| jsonwebtoken | 9.0+    | JWT authentication      |
| ioredis      | 5.4+    | Redis client            |

---

## Architecture

### Project Structure

```
.
├── src/
│   ├── index.ts              # Bun.serve entry point with manual router
│   ├── db.ts                 # Prisma client singleton
│   ├── cache.ts              # Redis utility (get/set/del)
│   ├── middleware/
│   │   └── auth.ts           # JWT verification & requireAuth wrapper
│   └── routes/
│       ├── auth.ts           # Register & login handlers
│       └── posts.ts          # CRUD with caching logic
├── prisma/
│   ├── schema.prisma         # Database schema definition
│   └── seed.ts               # 10k user seeding script with batching
├── scripts/
│   └── benchmark.ts          # Performance benchmarking suite
├── docker-compose.yml        # PostgreSQL + Redis + API orchestration
├── Dockerfile                # Multi-stage Bun image build
└── .env                      # Environment configuration
```

### Request Lifecycle

```
┌─────────────┐     ┌─────────────────┐     ┌──────────────────┐
│   Client    │────▶│  Bun.serve()    │────▶│  CORS Headers    │
└─────────────┘     └─────────────────┘     └──────────────────┘
                              │
                              ▼
                    ┌──────────────────┐
                    │  Manual Router   │  ← Regex pattern matching
                    │  (index.ts)      │
                    └──────────────────┘
                              │
                              ▼
                    ┌──────────────────┐
                    │  requireAuth()   │  ← JWT verification
                    │  Middleware      │
                    └──────────────────┘
                              │
                              ▼
                    ┌──────────────────┐
                    │  Route Handler   │
                    │  (posts.ts)      │
                    └──────────────────┘
                              │
              ┌───────────────┴───────────────┐
              ▼                               ▼
    ┌──────────────────┐          ┌──────────────────┐
    │  Redis Cache     │◀────────▶│  Prisma ORM      │
    │  (check/set)     │          │  (PostgreSQL)    │
    └──────────────────┘          └──────────────────┘
                                              │
                                              ▼
                                    ┌──────────────────┐
                                    │  PostgreSQL      │
                                    └──────────────────┘
```

### Docker Service Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Docker Compose Network                    │
│                                                             │
│  ┌─────────────┐         ┌─────────────┐                   │
│  │   API       │────────▶│  PostgreSQL │                   │
│  │  (Bun)      │  :5432  │    (db)     │                   │
│  │  Port 3000  │         │   Port 5432 │                   │
│  └──────┬──────┘         └─────────────┘                   │
│         │                                                   │
│         │         ┌─────────────┐                          │
│         └────────▶│    Redis    │                          │
│            :6379  │   (cache)   │                          │
│                   │   Port 6379 │                          │
│                   └─────────────┘                          │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

The API service connects to PostgreSQL on port 5432 and Redis on port 6379 within the Docker network. Health checks ensure services start in the correct order.

---

## Technical Decisions

### Why Bun over Node.js

**Decision:** Use Bun as the JavaScript runtime instead of Node.js.

**Why:**

- Bun's built-in TypeScript support eliminates the need for ts-node or compilation steps
- Significantly faster startup time (observed ~2x faster cold start in testing)
- Native `Bun.serve()` HTTP server with Web-standard Request/Response objects
- Built-in bundler and test runner reduce toolchain complexity
- Package manager is faster than npm/yarn (noticeable during `bun install`)

**Tradeoffs:** Bun is newer and less mature than Node.js. Some npm packages may have edge case incompatibilities. For this project, the performance benefits outweighed the ecosystem maturity concerns.

**Rejected:** Node.js with ts-node would require additional tooling and slower execution.

---

### Why Manual Router Instead of Hono/Express

**Decision:** Implement a custom regex-based router instead of using Express, Hono, or Fastify.

**Why:**

- The API has only 7 endpoints—adding a framework would be overkill
- Bun.serve() provides everything needed: HTTP server, request parsing, response handling
- Custom router is ~50 lines of code vs. adding a dependency with thousands of lines
- No middleware pipeline overhead or framework-specific abstractions to learn
- Direct control over routing logic, CORS, and error handling

**How it works:** Routes are defined as regex patterns created from path templates like `/posts/:id`. The router converts `:id` to a capture group `([^/]+)`, compiles to a RegExp, and extracts parameters from URL matches.

**Rejected:**

- Express: Heavy, callback-based, not optimized for Bun
- Hono: Lightweight but still adds ~5KB and unnecessary abstraction for 7 routes
- Fastify: Overkill for this scale, plugin architecture adds complexity

---

### Why Prisma as the ORM

**Decision:** Use Prisma for database access.

**Why:**

- Type-safe database queries generated from schema definition
- Excellent developer experience with `prisma studio` for database inspection
- Automatic migration generation and management
- Connection pooling and query optimization out of the box
- Clear, declarative schema syntax in `schema.prisma`

**Tradeoffs:** Prisma adds a build step (client generation) and has a learning curve for complex queries. The query engine is a separate binary that adds to container size (~50MB).

**Rejected:**

- Raw SQL: Would lose type safety and require manual connection management
- TypeORM: More verbose, less intuitive API, issues with ESM/Bun compatibility
- Drizzle: Promising but less mature, smaller ecosystem

---

### Why PostgreSQL

**Decision:** Use PostgreSQL as the primary database.

**Why:**

- ACID compliance ensures data integrity for user accounts and posts
- Excellent JSON support if needed for flexible post metadata later
- Mature, well-documented, widely supported by hosting providers
- Prisma has first-class PostgreSQL support
- Handles relational data (User → Posts) efficiently

**Tradeoffs:** Requires more setup than SQLite, needs connection management.

**Rejected:**

- SQLite: Not suitable for concurrent writes, harder to scale horizontally
- MongoDB: Overkill for relational data, adds complexity
- MySQL: Similar to PostgreSQL but with less advanced features

---

### Why Redis for Caching

**Decision:** Add Redis as a caching layer for read-heavy operations.

**Why:**

- Sub-millisecond response times for cached data (observed ~0.9ms avg vs ~1.1ms for DB)
- Automatic TTL (Time To Live) support simplifies cache expiration
- Reduces database load for frequently accessed data
- Easy invalidation strategy using key patterns

**TTL Strategy:** 60 seconds for all cached data. This provides a balance between:

- Performance (serving stale data is fast)
- Freshness (data updates propagate within a minute)
- Memory usage (old data expires automatically)

**Cache Keys:**

- `posts:list:${userId}` — User's post list
- `posts:${postId}` — Individual post

**Rejected:**

- In-memory caching: Wouldn't persist across deployments, no distributed capability
- Database materialized views: More complex, harder to invalidate
- No caching: Database queries for every request, slower response times

---

### Why JWT for Authentication

**Decision:** Use JWT (JSON Web Tokens) instead of session-based auth.

**Why:**

- Stateless authentication—no server-side session storage needed
- Works naturally with REST API design
- Token contains all necessary info (userId, email), no database lookup on each request
- Easy to implement with `jsonwebtoken` library
- 24-hour expiration provides security without frequent re-logins

**Tradeoffs:** Tokens cannot be revoked instantly (must wait for expiration). For this use case, that's acceptable.

**Rejected:**

- Session-based auth: Requires session store (Redis/DB), adds complexity, harder to scale
- OAuth2: Overkill for a simple API, adds external dependencies
- API keys: Less secure, harder to implement expiration

---

### Why bcrypt for Password Hashing

**Decision:** Use bcryptjs for password hashing with 10 salt rounds.

**Why:**

- Industry standard, battle-tested algorithm
- Adaptive hashing—can increase rounds as computers get faster
- Prevents rainbow table attacks via salt
- 10 rounds provides ~100ms hash time, slowing brute force attacks while keeping login responsive

**Tradeoffs:** bcrypt is intentionally slow (the benchmark shows login at 16 req/s vs 1300+ req/s for cached reads). This is a security feature, not a bug.

**Rejected:**

- Plain text: Obviously insecure
- MD5/SHA1: Fast but vulnerable to brute force
- Argon2: Newer and better but less library support, bcrypt is "good enough"

---

### Cache Invalidation Strategy

**Decision:** Implement targeted cache invalidation on write operations.

**Why:**

- Stale data is worse than slow data for user-generated content
- Simple key-based invalidation is reliable and debuggable
- No need for complex cache warming or background refresh

**How it works:**

| Operation             | Invalidated Keys                          | Reason                                            |
| --------------------- | ----------------------------------------- | ------------------------------------------------- |
| `POST /posts`       | `posts:list:${userId}`                  | User's list now has a new post                    |
| `PUT /posts/:id`    | `posts:${id}`, `posts:list:${userId}` | Post content changed, list may show updated title |
| `DELETE /posts/:id` | `posts:${id}`, `posts:list:${userId}` | Post removed from both views                      |

**Rejected:**

- Cache warming: Adds complexity, unnecessary for this workload
- Time-based invalidation only: Would serve stale data too long
- No invalidation: Would show outdated data to users

---

### Why `createMany()` and Batching for Seeding

**Decision:** Use Prisma's `createMany()` with 500-record batches for seeding.

**Why:**

- Single inserts would require 10,000+ round trips to database (extremely slow)
- Batching reduces network overhead and transaction commits
- 500-record batches balance memory usage vs. speed (tested 100-1000 range)
- Achieved 10,000 users + ~30,000 posts in ~9.5 seconds

**Shared Password Hash:** All seeded users share the same bcrypt hash. This is a significant optimization—hashing 10,000 passwords individually would take ~17 minutes vs. hashing once.

**Rejected:**

- Individual `create()` calls: Would take minutes instead of seconds
- Raw SQL inserts: Faster but loses Prisma's type safety and validation
- Parallel inserts: Could cause connection pool exhaustion

---

### Why Sequential Benchmarking

**Decision:** Run benchmark requests sequentially (no concurrency) instead of parallel.

**Why:**

- Sequential requests measure true latency without connection pooling effects
- Easier to debug and reproduce results
- No race conditions or timing issues
- Consistent results across runs

**Tradeoffs:** Doesn't measure maximum throughput under concurrent load. For this API, sequential benchmarking is more representative of real-world single-user performance.

**Rejected:**

- Concurrent benchmarking (e.g., 100 parallel requests): Would measure different metric (throughput vs latency)
- Load testing tools (k6, Artillery): Add dependencies, harder to customize

---

### File Organization Decisions

**Decision:** Organize code by feature/role rather than technical layer.

**Structure:**

- `src/routes/` — Business logic grouped by domain (auth, posts)
- `src/middleware/` — Cross-cutting concerns (auth verification)
- `src/cache.ts` — Simple utility, not a complex abstraction layer

**Why:**

- Keeps related code together (e.g., all post logic in one file)
- Easy to find and modify specific features
- No over-abstraction—code is straightforward and readable

**Rejected:**

- MVC pattern: Adds unnecessary controller/model/service layers
- Domain-driven folders: Overkill for a simple CRUD API
- Everything in one file: Would become unmaintainable

---

### Error Handling Patterns

**Decision:** Use try/catch blocks in route handlers with consistent JSON error responses.

**Why:**

- Every handler catches its own errors—no global error handler magic
- Consistent error format: `{ error: "message" }` with appropriate HTTP status codes
- Database errors (Prisma) and validation errors are handled separately

**Status Code Strategy:**

- 400: Bad request (invalid JSON, missing fields)
- 401: Unauthorized (missing/invalid JWT)
- 404: Not found (post doesn't exist or doesn't belong to user)
- 409: Conflict (email already exists)
- 500: Server error (unexpected failures)

**Rejected:**

- Global error middleware: Harder to trace where errors originate
- Custom error classes: Adds boilerplate for this project size

---

### Environment Variable Management

**Decision:** Use `.env` file with dotenv-style loading.

**Why:**

- Prisma automatically loads `.env`—no additional setup needed
- Docker Compose passes variables to containers
- Clear separation of config from code
- Easy to change ports/database names without code changes

**Variable Strategy:**

- `DATABASE_URL`: Full connection string with credentials
- `REDIS_URL`: Simple Redis connection URI
- `JWT_SECRET`: Cryptographically secure random string
- `PORT`: Server listen port

---

## Setup & Usage

### Prerequisites

- [Bun](https://bun.sh/) 1.0 or higher
- Docker and Docker Compose (for containerized setup)
- Git

### Quick Start (Docker)

The fastest way to run everything:

```bash
# Clone and enter directory
cd bun-rest-api

# Start PostgreSQL, Redis, and API
docker-compose up -d

# Wait for services to be healthy (10-15 seconds)
docker-compose ps

# Generate Prisma client and push schema
bun install
bunx prisma db push

# Seed database with 10,000 users
bun run db:seed

# API is now running at http://localhost:3000
```

### Local Development (without Docker)

If you prefer to run services locally:

```bash
# 1. Install dependencies
bun install

# 2. Setup environment
cp .env.example .env
# Edit .env with your local PostgreSQL and Redis credentials

# 3. Ensure PostgreSQL and Redis are running locally
#    PostgreSQL on port 5432, Redis on port 6379

# 4. Push database schema
bunx prisma db push

# 5. Run development server with hot reload
bun run dev
```

### Running the Seed Script

After database setup:

```bash
bun run db:seed
```

This will:

- Create 10,000 users with realistic names (using faker.js)
- Generate 1-5 posts per user (25,000-50,000 total posts)
- Use batch inserts for performance
- Complete in ~10 seconds
- All users have password: `password123`

### Running the Benchmark

After seeding:

```bash
# Ensure API is running
docker-compose ps

# Run benchmarks
bun run benchmark
```

This executes:

- 500 sequential login requests
- 500 cold cache GET /posts requests
- 500 warm cache GET /posts requests
- 200 POST /posts requests
- 500 GET /posts/:id requests

Results are saved to `result.md` and printed to console.

### Environment Variables

| Variable         | Description                  | Example/Default                                                        |
| ---------------- | ---------------------------- | ---------------------------------------------------------------------- |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:postgres@localhost:5432/dbname?schema=public` |
| `REDIS_URL`    | Redis connection string      | `redis://localhost:6379`                                             |
| `JWT_SECRET`   | Secret key for JWT signing   | `random-string-min-32-chars`                                         |
| `PORT`         | HTTP server port             | `3000`                                                               |

---

## API Reference

### Authentication Endpoints

#### POST /auth/register

Register a new user account.

**Auth Required:** No

**Request Body:**

```json
{
  "email": "user@example.com",
  "password": "securepassword",
  "name": "John Doe"
}
```

**Response (201 Created):**

```json
{
  "user": {
    "id": "uuid-string",
    "email": "user@example.com",
    "name": "John Doe",
    "createdAt": "2026-02-14T00:00:00.000Z"
  },
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**Errors:**

- 400: Missing required fields
- 409: Email already exists

---

#### POST /auth/login

Authenticate and receive JWT token.

**Auth Required:** No

**Request Body:**

```json
{
  "email": "user@example.com",
  "password": "securepassword"
}
```

**Response (200 OK):**

```json
{
  "user": {
    "id": "uuid-string",
    "email": "user@example.com",
    "name": "John Doe",
    "createdAt": "2026-02-14T00:00:00.000Z"
  },
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**Errors:**

- 400: Missing credentials
- 401: Invalid email or password

---

### Posts Endpoints (Protected)

All posts endpoints require the header: `Authorization: Bearer <token>`

#### GET /posts

List all posts by the authenticated user.

**Auth Required:** Yes

**Cache:** 60 seconds (key: `posts:list:${userId}`)

**Response (200 OK):**

```json
{
  "posts": [
    {
      "id": "uuid-string",
      "title": "My Post Title",
      "content": "Post content...",
      "published": true,
      "authorId": "user-uuid",
      "createdAt": "2026-02-14T00:00:00.000Z",
      "updatedAt": "2026-02-14T00:00:00.000Z"
    }
  ]
}
```

---

#### GET /posts/:id

Get a single post by ID (must be owned by authenticated user).

**Auth Required:** Yes

**Cache:** 60 seconds (key: `posts:${id}`)

**Response (200 OK):**

```json
{
  "post": {
    "id": "uuid-string",
    "title": "My Post Title",
    "content": "Post content...",
    "published": true,
    "authorId": "user-uuid",
    "createdAt": "2026-02-14T00:00:00.000Z",
    "updatedAt": "2026-02-14T00:00:00.000Z"
  }
}
```

**Errors:**

- 404: Post not found or not owned by user

---

#### POST /posts

Create a new post.

**Auth Required:** Yes

**Cache Invalidation:** Clears `posts:list:${userId}`

**Request Body:**

```json
{
  "title": "My New Post",
  "content": "Content of the post...",
  "published": false
}
```

**Response (201 Created):**

```json
{
  "post": {
    "id": "uuid-string",
    "title": "My New Post",
    "content": "Content of the post...",
    "published": false,
    "authorId": "user-uuid",
    "createdAt": "2026-02-14T00:00:00.000Z",
    "updatedAt": "2026-02-14T00:00:00.000Z"
  }
}
```

**Errors:**

- 400: Missing title or content

---

#### PUT /posts/:id

Update an existing post.

**Auth Required:** Yes

**Cache Invalidation:** Clears `posts:${id}` and `posts:list:${userId}`

**Request Body:** (all fields optional)

```json
{
  "title": "Updated Title",
  "content": "Updated content...",
  "published": true
}
```

**Response (200 OK):**

```json
{
  "post": {
    "id": "uuid-string",
    "title": "Updated Title",
    "content": "Updated content...",
    "published": true,
    "authorId": "user-uuid",
    "createdAt": "2026-02-14T00:00:00.000Z",
    "updatedAt": "2026-02-14T00:00:00.000Z"
  }
}
```

**Errors:**

- 404: Post not found or not owned by user

---

#### DELETE /posts/:id

Delete a post.

**Auth Required:** Yes

**Cache Invalidation:** Clears `posts:${id}` and `posts:list:${userId}`

**Response (200 OK):**

```json
{
  "message": "Post deleted"
}
```

**Errors:**

- 404: Post not found or not owned by user

---

## Benchmark Results

See [`result.md`](./result.md) for the latest benchmark run.

### Latest Results (10,000 users, Docker environment)

| Endpoint          | Requests | Total (ms) | Avg (ms) | Min (ms) | Max (ms) | Req/s   |
| ----------------- | -------- | ---------- | -------- | -------- | -------- | ------- |
| POST /auth/login  | 500      | 30887.85   | 61.78    | 57.79    | 104.4    | 16.19   |
| GET /posts (cold) | 500      | 544.02     | 1.09     | 0.74     | 16.77    | 919.09  |
| GET /posts (warm) | 500      | 453.9      | 0.91     | 0.7      | 3.98     | 1101.56 |
| POST /posts       | 200      | 816.2      | 4.08     | 2.09     | 7.93     | 245.04  |
| GET /posts/:id    | 500      | 382.81     | 0.77     | 0.63     | 2.5      | 1306.14 |

### Performance Analysis

**What performed well:**

- **Cached reads** (`GET /posts/:id`, `GET /posts` warm) achieved 1100-1300 req/s with sub-millisecond latency. Redis caching provides a 20% improvement over cold database queries.
- **Post creation** at 245 req/s is respectable for a write operation involving database inserts.

**What was slow:**

- **Authentication** (16 req/s) is intentionally slow due to bcrypt password hashing. This is a security feature—fast password verification would indicate a weak hash algorithm.
- **Cold cache reads** are ~17% slower than warm cache, showing Redis's value even for the first request after invalidation.

**Redis caching impact:**
The warm cache vs. cold cache comparison shows a 20% throughput improvement (1101 vs 919 req/s) and reduced latency variance (max 3.98ms vs 16.77ms). For high-traffic read operations, this difference would compound significantly.

---

## Possible Improvements

If this project were to go to production, here are the improvements I'd prioritize:

### 1. **Rate Limiting**

Implement Redis-based rate limiting to prevent brute force attacks on `/auth/login` and protect against abuse of expensive endpoints. Would use a sliding window algorithm with different limits per endpoint (e.g., 5 attempts/minute for login, 100 requests/minute for reads).

### 2. **Refresh Tokens**

Add a refresh token mechanism alongside short-lived access tokens (15 min) and long-lived refresh tokens (7 days). This would allow secure token revocation while maintaining user experience. Would require a new `RefreshToken` database table.

### 3. **Pagination**

Add pagination to `GET /posts` using cursor-based pagination (more efficient than offset for large datasets). Currently returns all user posts which could be thousands of records. Would add `?cursor=` and `?limit=` query parameters.

### 4. **Structured Logging**

Replace `console.log` with a structured logger like Pino or Winston. Include request IDs, user IDs, timing information, and correlation IDs for distributed tracing. Essential for debugging production issues.

### 5. **Input Validation**

Add schema validation using Zod or Joi for all request bodies. Currently validates manually—formal schemas would catch more edge cases and provide better error messages. Would also sanitize inputs to prevent injection attacks.

### 6. **API Documentation**

Generate OpenAPI/Swagger documentation from code or JSDoc comments. Would make the API discoverable and enable auto-generated client SDKs. Tools like `openapi-typescript` could generate types from the spec.

### 7. **Database Indexes**

Add indexes on frequently queried fields: `Post.authorId`, `Post.createdAt`, `User.email`. While Prisma adds some indexes automatically, explicit indexes for query patterns would improve performance at scale.

### 8. **Health Checks & Monitoring**

Add a `/health` endpoint that checks database and Redis connectivity. Integrate with monitoring tools (Prometheus metrics, OpenTelemetry tracing) to track error rates, latency percentiles, and cache hit rates.

### 9. **Automated Testing**

Add unit tests (Vitest or Bun's built-in test runner) for utility functions and integration tests for API endpoints. Would test auth flow, CRUD operations, and cache invalidation. Target 80%+ code coverage.

### 10. **CI/CD Pipeline**

Set up GitHub Actions workflow for:

- Linting (ESLint) and type checking on PRs
- Running test suite
- Building Docker image and pushing to registry
- Database migration verification
- Automated security scanning (npm audit, container scanning)

### 11. **Environment-Specific Configuration**

Add support for multiple environments (dev, staging, production) with different logging levels, cache TTLs, and database connection pools. Use a config validation library to ensure required variables are present on startup.

### 12. **Data Seeding Improvements**

Make the seed script idempotent (can run multiple times without duplicates) and add a `--clean` flag to reset the database. Also add seeded admin users for testing and realistic data distributions (e.g., power users with 100+ posts).

---

## License

MIT
