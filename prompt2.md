---
**Add Redis caching, database seeding, and benchmarking to the existing Bun + Prisma API.**


**Redis setup:**


* Add a Redis container to `docker-compose.yml`
* Create a simple Redis client utility using `ioredis`
* Add caching to the following endpoints:
  * `GET /posts` – cache the user's post list for 60 seconds, keyed by userId
  * `GET /posts/:id` – cache individual posts for 60 seconds, keyed by postId
* Invalidate relevant cache on `POST /posts`, `PUT /posts/:id`, and `DELETE /posts/:id`


**Seed script (`prisma/seed.ts`):**


* Create 10,000 users with realistic fake data (use `@faker-js/faker`)
* Each user gets a hashed password (use a single shared hash for speed)
* Each user gets between 1 and 5 random posts
* Run with `bun prisma/seed.ts`
* Log progress every 1,000 users
* Use `prisma.user.createMany()` and batch inserts for performance


**Benchmark script (`scripts/benchmark.ts`):**


* First, pick a random seeded user and login to get a JWT token
* Benchmark the following scenarios sequentially:
  1. `POST /auth/login` – 500 requests
  1. `GET /posts` (authenticated, cold cache) – 500 requests
  1. `GET /posts` (authenticated, warm cache / second run) – 500 requests
  1. `POST /posts` (create post) – 200 requests
  1. `GET /posts/:id` (single post) – 500 requests
* For each scenario, measure and record: total time, avg latency, min/max latency, requests/sec
* Use `Bun.nanoseconds()` or `performance.now()` for timing
* Run requests sequentially (no concurrency) for consistent results
* Run with `bun scripts/benchmark.ts`


**Results output (`result.md`):**


* The benchmark script must write a `result.md` file automatically after finishing
* Format it as a markdown table like:


```
# Benchmark Results

**Date:** {timestamp}
**Users in DB:** 10,000
**Environment:** Bun + Prisma + PostgreSQL + Redis (Docker)

| Endpoint | Requests | Total (ms) | Avg (ms) | Min (ms) | Max (ms) | Req/s |
|---|---|---|---|---|---|---|
| POST /auth/login | 500 | ... | ... | ... | ... | ... |
| GET /posts (cold) | 500 | ... | ... | ... | ... | ... |
| GET /posts (warm) | 500 | ... | ... | ... | ... | ... |
| POST /posts | 200 | ... | ... | ... | ... | ... |
| GET /posts/:id | 500 | ... | ... | ... | ... | ... |
```


**Requirements:**


* Do not modify existing endpoint logic, only add the Redis caching layer
* Keep the Redis utility simple — no abstraction library, just `get`/`set`/`del` with JSON serialization
* Seed and benchmark scripts must be standalone and runnable independently
* Update `README.md` with instructions for seeding and running benchmarks

---
