# Benchmark Results

**Date:** 2026-02-14T00:53:15.021Z
**Users in DB:** 10.000
**Environment:** Bun + Prisma + PostgreSQL + Redis (Docker)

| Endpoint | Requests | Total (ms) | Avg (ms) | Min (ms) | Max (ms) | Req/s |
|---|---|---|---|---|---|---|
| POST /auth/login | 500 | 29993 | 59.99 | 56.21 | 71.72 | 16.67 |
| GET /posts (cold) | 500 | 359.25 | 0.72 | 0.56 | 16.5 | 1391.81 |
| GET /posts (warm) | 500 | 316.81 | 0.63 | 0.53 | 2.26 | 1578.22 |
| POST /posts | 200 | 811.5 | 4.06 | 2.46 | 15.94 | 246.46 |
| GET /posts/:id | 500 | 297.15 | 0.59 | 0.53 | 2.87 | 1682.67 |
