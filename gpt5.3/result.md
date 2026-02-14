# Benchmark Results

**Date:** 2026-02-14T00:38:21.676Z
**Users in DB:** 10.000
**Environment:** Bun + Prisma + PostgreSQL + Redis (Docker)

| Endpoint | Requests | Total (ms) | Avg (ms) | Min (ms) | Max (ms) | Req/s |
|---|---|---|---|---|---|---|
| POST /auth/login | 500 | 24900.59 | 49.80 | 48.10 | 66.77 | 20.08 |
| GET /posts (cold) | 500 | 457.32 | 0.91 | 0.64 | 18.35 | 1093.33 |
| GET /posts (warm) | 500 | 384.56 | 0.77 | 0.64 | 2.77 | 1300.19 |
| POST /posts | 200 | 817.65 | 4.09 | 2.35 | 16.12 | 244.60 |
| GET /posts/:id | 500 | 348.29 | 0.70 | 0.61 | 2.88 | 1435.58 |
