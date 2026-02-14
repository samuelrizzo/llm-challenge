# Benchmark Results

**Date:** 2026-02-14T00:47:43.518Z
**Users in DB:** 10000
**Environment:** Bun + Prisma + PostgreSQL + Redis (Docker)

| Endpoint | Requests | Total (ms) | Avg (ms) | Min (ms) | Max (ms) | Req/s |
|---|---|---|---|---|---|---|
| POST /auth/login | 500 | 32195.55 | 64.39 | 57.93 | 146.28 | 15.53 |
| GET /posts (cold) | 500 | 423.13 | 0.85 | 0.64 | 20.85 | 1181.68 |
| GET /posts (warm) | 500 | 390.57 | 0.78 | 0.64 | 2.86 | 1280.18 |
| POST /posts | 200 | 1017.74 | 5.09 | 2.39 | 39.94 | 196.51 |
| GET /posts/:id | 500 | 417.29 | 0.83 | 0.61 | 5.64 | 1198.22 |
