# Benchmark Results

**Date:** 2026-02-14T00:49:01.825Z
**Users in DB:** 10,000
**Environment:** Bun + Prisma + PostgreSQL + Redis (Docker)

| Endpoint | Requests | Total (ms) | Avg (ms) | Min (ms) | Max (ms) | Req/s |
|---|---|---|---|---|---|---|
| POST /auth/login | 500 | 30887.85 | 61.78 | 57.79 | 104.4 | 16.19 |
| GET /posts (cold) | 500 | 544.02 | 1.09 | 0.74 | 16.77 | 919.09 |
| GET /posts (warm) | 500 | 453.9 | 0.91 | 0.7 | 3.98 | 1101.56 |
| POST /posts | 200 | 816.2 | 4.08 | 2.09 | 7.93 | 245.04 |
| GET /posts/:id | 500 | 382.81 | 0.77 | 0.63 | 2.5 | 1306.14 |
