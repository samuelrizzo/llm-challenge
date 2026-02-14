# Bun + Prisma REST API

A high-performance REST API built with Bun, TypeScript, Prisma ORM, PostgreSQL, and Redis caching.

## Project Overview

This project is a production-ready REST API implementing user authentication and post management with the following features:

- **User Authentication**: JWT-based auth with bcrypt password hashing
- **Post CRUD**: Full create, read, update, delete operations for blog posts
- **Redis Caching**: 60-second TTL caching for read operations
- **Database Seeding**: Generate 10,000 users with realistic fake data
- **Benchmarking**: Performance testing script with detailed metrics

### Tech Stack

| Component | Technology | Version |
|-----------|------------|---------|
| Runtime | Bun | 1.3.x |
| Language | TypeScript | 5.3.x |
| ORM | Prisma | 5.10.x |
| Database | PostgreSQL | 15-alpine |
| Cache | Redis | 7-alpine |
| Password Hashing | bcryptjs | 2.4.x |
| JWT | jsonwebtoken | 9.0.x |
| Redis Client | ioredis | 5.3.x |
| Fake Data | @faker-js/faker | 8.4.x |

## Architecture

### Project Structure

```
.
├── .env                    # Environment variables (not committed)
├── .env.example            # Environment template
├── .gitignore
├── Dockerfile              # Bun app container definition
├── docker-compose.yml      # Multi-service orchestration
├── package.json            # Dependencies and scripts
├── tsconfig.json           # TypeScript configuration
├── README.md               # This file
├── result.md               # Benchmark results
├── prisma/
│   ├── schema.prisma       # Database schema
│   └── seed.ts            # Database seeding script
├── scripts/
│   └── benchmark.ts       # Performance benchmarking script
└── src/
    ├── db.ts              # Prisma client singleton
    ├── redis.ts           # Redis client and caching utilities
    └── index.ts           # Main API server and routes
```

### Request Lifecycle

```
1. Client Request
       │
       ▼
2. Bun.serve() receives HTTP request
       │
       ▼
3. Route matching (manual string/regex matching in router)
       │
       ▼
4. Auth endpoints → skip middleware
   Protected endpoints → requireAuth() validates JWT
       │
       ▼
5. Handler executes business logic
       │
       ├──► Prisma (PostgreSQL) for data persistence
       │
       └──► Redis for caching (GET endpoints)
       │
       ▼
6. Cache invalidation on mutations (POST/PUT/DELETE)
       │
       ▼
7. JSON response sent to client
```

### Docker Services Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Docker Network                       │
│                                                         │
│  ┌─────────────┐     ┌─────────────┐                  │
│  │    API      │────▶│  PostgreSQL │                  │
│  │  (Bun)     │     │    (db)     │                  │
│  │  :3000     │     │   :5432     │                  │
│  └─────────────┘     └─────────────┘                  │
│         │                                           │
│         │              ┌─────────────┐               │
│         └─────────────▶│   Redis     │               │
│                        │  :6379      │               │
│                        └─────────────┘               │
└─────────────────────────────────────────────────────────┘
         │
         ▼
   Host Machine
   (localhost:3000)
```

- **API Container**: Connects to PostgreSQL via `db:5432` and Redis via `redis:6379` (Docker DNS)
- **PostgreSQL**: Persists User and Post data with volume mount for persistence
- **Redis**: In-memory cache for read-heavy endpoints
- **Healthchecks**: Both db and redis use healthchecks; API waits for them to be healthy before starting

## Technical Decisions

### **Decision:** Bun as the JavaScript runtime

**Why:** Bun was chosen as the primary runtime for several reasons specific to this project:
- **Native TypeScript support**: Bun runs `.ts` files directly without transpilation, eliminating build steps during development
- **Built-in package manager**: `bun install` is significantly faster than npm/yarn
- **Web-standard APIs**: Bun implements the standard `fetch`, `Request`, and `Response` APIs natively, making the Web Fetch API available server-side
- **Smaller binary size**: The Bun runtime is more compact than Node.js

**Tradeoffs considered:**
- Node.js has larger ecosystem and more battle-tested libraries
- Some npm packages may have compatibility issues (rare in practice)

---

### **Decision:** Manual router with `Bun.serve()` instead of a framework

**Why:** A minimal, framework-less approach was chosen to keep the project simple and educational:
- **No abstraction layers**: Direct access to Request/Response objects
- **Easier to understand**: Every line of routing logic is visible
- **Smaller bundle**: No additional framework dependencies
- **Sufficient for this scope**: The API has only 7 endpoints; complex routing isn't needed

**Tradeoffs considered:**
- Rejected: **Hono** - Good framework but adds unnecessary abstraction for 7 routes
- Rejected: **Express** - Most popular but callback-based and slower
- Tradeoff: Manual route matching is less flexible; would need a library for complex routing patterns

---

### **Decision:** Prisma as the ORM

**Why:** Prisma provides an excellent developer experience:
- **Type safety**: Full TypeScript support with generated types
- **Migration system**: Schema-first approach with `prisma migrate`
- **Query builder**: Intuitive chainable API for complex queries
- **Documentation**: Excellent docs and type-safe database access

**Tradeoffs considered:**
- Rejected: **Drizzle ORM** - Lighter but less mature ecosystem
- Rejected: **TypeORM** - More feature-rich but heavier; Prisma is simpler
- **Noticed tradeoff**: Prisma adds some runtime overhead compared to raw SQL; for extremely high-throughput scenarios, raw queries or query builders might be faster

---

### **Decision:** PostgreSQL over other databases

**Why:** PostgreSQL was chosen for its:
- **Relational integrity**: Foreign key constraints ensure data consistency
- **JSON support**: Can handle semi-structured data if needed
- **Mature ecosystem**: Excellent tooling, pgAdmin, etc.
- **ACID compliance**: Reliable transactions for financial/data-critical operations

**Tradeoffs considered:**
- Rejected: **MySQL** - Slightly faster for simple reads/writes but less feature-rich
- Rejected: **MongoDB** - Document model doesn't fit the relational User→Post relationship well
- Rejected: **SQLite** - Not suitable for production with concurrent writes

---

### **Decision:** Redis for caching with 60-second TTL

**Why:** Redis caching was added to reduce database load:
- **60-second TTL**: Short enough that stale data isn't a major concern for this use case; long enough to significantly reduce DB queries
- **Simple key strategy**: 
  - User posts list: `user:{userId}:posts`
  - Single post: `post:{postId}`
- **ioredis client**: Battle-tested, well-maintained Node.js Redis client

**Tradeoffs considered:**
- Tradeoff: 60 seconds means up to 1 minute of stale data; acceptable for this read-heavy workload
- Tradeoff: Cache invalidation adds complexity; eventual consistency issues possible
- Alternative considered: **No caching** - Would work but would stress the database more

---

### **Decision:** JWT for authentication instead of sessions

**Why:** JWT was chosen for:
- **Stateless**: No server-side session storage needed
- **Scalable**: Works across multiple API instances
- **Standard**: Widely adopted, well-understood pattern
- **Mobile-friendly**: Easy to store in mobile app keychains

**Tradeoffs considered:**
- Rejected: **Session-based auth** - Requires sticky sessions or shared session store
- **Noticed tradeoff**: JWTs can't be invalidated before expiry; implemented 24-hour expiry to limit exposure window
- **Improvement would add**: Refresh tokens for longer-lived sessions without long-lived access tokens

---

### **Decision:** bcrypt for password hashing

**Why:** bcrypt is the gold standard for password hashing:
- **Adaptive cost**: Can increase work factor as hardware improves
- **Built-in salt**: Prevents rainbow table attacks
- **Well-audited**: Battle-tested for 20+ years

**Tradeoffs considered:**
- **Noticed tradeoff**: bcrypt is intentionally slow (~64ms per hash in benchmarks); this is a feature for security but impacts login performance
- Tradeoff: Using cost factor 10 (default); could increase to 12 for more security at the cost of ~4x performance

---

### **Decision:** Cache invalidation strategy

**Why:** The invalidation strategy was designed for simplicity and correctness:
- **On POST (create)**: Invalidate user's post list cache (new post added)
- **On PUT (update)**: Invalidate both user's post list AND the specific post cache
- **On DELETE**: Invalidate both (post removed)

**How it works:**
```typescript
// GET /posts - Read-through caching
const cached = await cacheGet(cacheKey);
if (cached) return cached;  // Return cache, skip DB
const posts = await prisma.post.findMany(...);
await cacheSet(cacheKey, posts, 60);  // Store in cache

// POST /posts - Write-through invalidation
await prisma.post.create(...);
await cacheDel(cacheKeyUserPosts(userId));  // Invalidate list
```

**Tradeoffs considered:**
- Tradeoff: Potential cache stampede - multiple requests could hit DB simultaneously after invalidation
- Alternative: Write-through caching (update cache on write) - more complex, better for read-heavy loads

---

### **Decision:** Batch inserts in seed script

**Why:** Performance was critical for seeding 10,000 users:
- **`createMany()`**: Single INSERT statement for 1000 users vs 1000 individual inserts
- **Cached password hash**: Pre-computed bcrypt hash to avoid 10,000 hashing operations
- **Progress logging**: Every 1,000 users to track long-running operation

**Tradeoffs considered:**
- Tradeoff: `createMany()` bypasses Prisma's middlewares and validation; data must be pre-validated
- Alternative: Would need transactions for true atomicity with related data

---

### **Decision:** Sequential benchmarking (no concurrency)

**Why:** Sequential requests were used for consistency:
- **Deterministic results**: No race conditions or resource contention between requests
- **Clear cold vs warm comparison**: First run always hits database, second always hits cache
- **Easier debugging**: Each request completes before the next starts

**Tradeoffs considered:**
- Tradeoff: Doesn't reflect real-world concurrent load
- **Improvement would add**: Concurrent benchmark mode to measure true throughput under load

---

### **Decision:** Error handling with proper HTTP status codes

**Why:** Standard HTTP status codes communicate errors clearly:
- **400**: Bad Request - Missing/invalid input
- **401**: Unauthorized - Missing or invalid JWT
- **404**: Not Found - Resource doesn't exist or not owned by user
- **500**: Internal Server Error - Catch-all for unexpected errors

**Pattern used:**
```typescript
if (!email || !password) {
  return sendJson({ error: 'Missing required fields' }, 400);
}
```

---

### **Decision:** Environment variables for configuration

**Why:** Environment-based configuration is production best practice:
- **12-Factor App**: Config stored in environment, not code
- **Docker integration**: Environment variables are the standard way to configure containers
- **Security**: Secrets (JWT_SECRET) aren't committed to version control

**Tradeoffs considered:**
- Tradeoff: Requires `.env` file locally; docker-compose handles production env vars

---

### **Decision:** Binary targets in Prisma schema

**Why:** Required for cross-platform compatibility:
- **`native`**: For local development (Windows/macOS)
- **`debian-openssl-3.0.x`**: For Docker container (Debian-based)

**Tradeoffs considered:**
- Without this, Prisma Client generated on Windows fails to run in Linux Docker container

---

## Setup & Usage

### Prerequisites

- **Docker** (with Docker Compose)
- **Bun** runtime (optional - can run via Docker)

### Quick Start

```bash
# 1. Clone the repository
git clone <repository-url>
cd bun-prisma-api

# 2. Start all services
docker-compose up --build

# 3. Verify services are running
docker ps
# Should show: minimax25-api, minimax25-db, minimax25-redis
```

### Local Development (without Docker)

```bash
# Install dependencies
bun install

# Generate Prisma client
bunx prisma generate

# Push schema to database
bunx prisma db push

# Start development server with hot reload
bun run dev

# API available at http://localhost:3000
```

### Seeding the Database

```bash
# Seeds 10,000 users with 1-5 posts each
bun run seed
```

**Expected output:**
```
Starting seed...
Creating 10000 users with 1-5 posts each...
Created 1000 users (total: 1000)
...
✅ Seed complete!
Total users: 10000
Total posts: ~30000
```

### Running Benchmarks

```bash
# Requires API to be running
bun run benchmark
```

This will run performance tests and generate `result.md`.

## Environment Variables

| Variable | Description | Required | Default |
|----------|-------------|----------|---------|
| `DATABASE_URL` | PostgreSQL connection string | Yes | - |
| `JWT_SECRET` | Secret key for JWT signing | Yes | - |
| `PORT` | HTTP server port | No | `3000` |
| `REDIS_URL` | Redis connection URL | No | `redis://localhost:6379` |

**Example `.env`:**
```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/mydb?schema=public"
JWT_SECRET="your-32-character-secret-key-here"
PORT=3000
REDIS_URL="redis://localhost:6379"
```

## API Reference

### Authentication Endpoints

#### POST /auth/register

Register a new user account.

| Attribute | Value |
| **Auth Required|-----------|-------|
** | No |
| **Content-Type** | application/json |

**Request Body:**
```json
{
  "email": "user@example.com",
  "name": "John Doe",
  "password": "password123"
}
```

**Response (201 Created):**
```json
{
  "user": {
    "id": "uuid-string",
    "email": "user@example.com",
    "name": "John Doe",
    "createdAt": "2026-02-13T12:00:00.000Z"
  }
}
```

**Error Responses:**
- `400`: Missing required fields or email already registered

---

#### POST /auth/login

Authenticate and receive a JWT token.

| Attribute | Value |
|-----------|-------|
| **Auth Required** | No |
| **Content-Type** | application/json |

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

**Response (200 OK):**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**Error Responses:**
- `400`: Missing credentials
- `401`: Invalid credentials

---

### Post Endpoints

All post endpoints require authentication via `Authorization: Bearer <token>` header.

#### GET /posts

Retrieve all posts owned by the authenticated user.

| Attribute | Value |
|-----------|-------|
| **Auth Required** | Yes |
| **Caching** | 60 seconds (Redis) |

**Request:**
```bash
curl -X GET http://localhost:3000/posts \
  -H "Authorization: Bearer <token>"
```

**Response (200 OK):**
```json
{
  "posts": [
    {
      "id": "uuid-string",
      "title": "My Post",
      "content": "Post content...",
      "published": true,
      "authorId": "user-uuid",
      "createdAt": "2026-02-13T12:00:00.000Z",
      "updatedAt": "2026-02-13T12:00:00.000Z"
    }
  ]
}
```

---

#### GET /posts/:id

Retrieve a single post by ID (only if owned by authenticated user).

| Attribute | Value |
|-----------|-------|
| **Auth Required** | Yes |
| **Caching** | 60 seconds (Redis) |

**Request:**
```bash
curl -X GET http://localhost:3000/posts/{post-id} \
  -H "Authorization: Bearer <token>"
```

**Response (200 OK):**
```json
{
  "post": {
    "id": "uuid-string",
    "title": "My Post",
    "content": "Post content...",
    "published": true,
    "authorId": "user-uuid",
    "createdAt": "2026-02-13T12:00:00.000Z",
    "updatedAt": "2026-02-13T12:00:00.000Z"
  }
}
```

**Error Responses:**
- `404`: Post not found or not owned by user

---

#### POST /posts

Create a new post.

| Attribute | Value |
|-----------|-------|
| **Auth Required** | Yes |
| **Cache Invalidation** | User's posts list |

**Request:**
```bash
curl -X POST http://localhost:3000/posts \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <token>" \
  -d '{"title": "New Post", "content": "Post content", "published": false}'
```

**Response (201 Created):**
```json
{
  "post": {
    "id": "uuid-string",
    "title": "New Post",
    "content": "Post content",
    "published": false,
    "authorId": "user-uuid",
    "createdAt": "2026-02-13T12:00:00.000Z",
    "updatedAt": "2026-02-13T12:00:00.000Z"
  }
}
```

**Error Responses:**
- `400`: Missing required fields (title, content)

---

#### PUT /posts/:id

Update an existing post.

| Attribute | Value |
|-----------|-------|
| **Auth Required** | Yes |
| **Cache Invalidation** | User's posts list + specific post |

**Request:**
```bash
curl -X PUT http://localhost:3000/posts/{post-id} \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <token>" \
  -d '{"title": "Updated Title", "published": true}'
```

**Response (200 OK):**
```json
{
  "post": {
    "id": "uuid-string",
    "title": "Updated Title",
    "content": "Post content",
    "published": true,
    "authorId": "user-uuid",
    "createdAt": "2026-02-13T12:00:00.000Z",
    "updatedAt": "2026-02-13T12:10:00.000Z"
  }
}
```

**Error Responses:**
- `404`: Post not found or not owned by user

---

#### DELETE /posts/:id

Delete a post.

| Attribute | Value |
|-----------|-------|
| **Auth Required** | Yes |
| **Cache Invalidation** | User's posts list + specific post |

**Request:**
```bash
curl -X DELETE http://localhost:3000/posts/{post-id} \
  -H "Authorization: Bearer <token>"
```

**Response (200 OK):**
```json
{
  "message": "Post deleted"
}
```

**Error Responses:**
- `404`: Post not found or not owned by user

---

## Benchmark Results

### Latest Results

| Endpoint | Requests | Total (ms) | Avg (ms) | Min (ms) | Max (ms) | Req/s |
|---|---|---|---|---|---|---|
| POST /auth/login | 500 | 32195.55 | 64.39 | 57.93 | 146.28 | 15.53 |
| GET /posts (cold) | 500 | 423.13 | 0.85 | 0.64 | 20.85 | 1181.68 |
| GET /posts (warm) | 500 | 390.57 | 0.78 | 0.64 | 2.86 | 1280.18 |
| POST /posts | 200 | 1017.74 | 5.09 | 2.39 | 39.94 | 196.51 |
| GET /posts/:id | 500 | 417.29 | 0.83 | 0.61 | 5.64 | 1198.22 |

**Date:** 2026-02-14
**Users in DB:** 10,000
**Environment:** Bun + Prisma + PostgreSQL + Redis (Docker)

### Interpretation

1. **Login is the slowest operation (~64ms avg)**
   - This is expected due to bcrypt's intentional slowness for security
   - At ~15 req/s, bcrypt effectively rate-limits brute force attacks
   - This is a feature, not a bug

2. **Redis caching shows significant improvement**
   - Cold cache: ~0.85ms average (database query required)
   - Warm cache: ~0.78ms average (~8% improvement)
   - At ~1200 req/s, cached endpoints can handle significant throughput
   - The biggest win is reduced database load, not latency

3. **POST /posts is reasonably fast (~5ms avg)**
   - Includes database write + cache invalidation
   - At ~196 req/s, sufficient for typical write loads

4. **Single post reads are very fast (~0.83ms)**
   - Both cold and warm are fast (small dataset per user)
   - ~1200 req/s throughput possible

---

## Possible Improvements

### 1. Rate Limiting

Add rate limiting to prevent abuse:
```typescript
// Using ioredis-rate-limit or express-rate-limit
const rateLimit = require('express-rate-limit');
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100 // limit each IP to 100 requests per windowMs
});
```

### 2. Refresh Tokens

Current JWT expires in 24 hours. Add refresh tokens for:
- Shorter access token expiry (15 minutes)
- Refresh token for obtaining new access tokens
- Ability to revoke sessions

### 3. Pagination

Add limit/offset or cursor-based pagination:
```typescript
GET /posts?limit=20&offset=0
GET /posts?cursor=last-post-id&limit=20
```

### 4. Structured Logging

Replace `console.error()` with structured logging:
- Use `pino` or `winston` for JSON logging
- Add request IDs for tracing
- Log levels: debug, info, warn, error

### 5. API Versioning

Add version prefix for backwards compatibility:
```typescript
// Current: /auth/register
// Versioned: /v1/auth/register
```

### 6. Input Validation

Add robust input validation with `zod` or `joi`:
- Email format validation
- Password strength requirements
- Content length limits
- XSS prevention

### 7. Unit & Integration Tests

Add test coverage:
```bash
# Test runner: vitest or bun test
import { describe, it, expect } from 'vitest';

describe('auth', () => {
  it('should register user', async () => {
    const res = await register({ email: 'test@test.com', ... });
    expect(res.status).toBe(201);
  });
});
```

### 8. CI/CD Pipeline

Add GitHub Actions or similar:
- Run tests on PR
- Build Docker image on merge to main
- Deploy to staging/production

### 9. Database Connection Pooling

Configure Prisma connection pool for production:
```typescript
// In Prisma Client initialization
new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL + "&pool_timeout=10"
    }
  }
});
```

### 10. HTTPS/TLS

Add TLS in production:
- Terminate TLS at load balancer (nginx, CloudFlare)
- Or use Bun's built-in HTTPS support

---

## License

MIT
