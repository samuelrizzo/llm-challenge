import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const BASE_URL = process.env.API_URL || "http://localhost:3000";

interface BenchmarkResult {
  endpoint: string;
  requests: number;
  totalMs: number;
  avgMs: number;
  minMs: number;
  maxMs: number;
  rps: number;
}

async function bench(
  label: string,
  count: number,
  fn: () => Promise<Response>,
): Promise<BenchmarkResult> {
  const latencies: number[] = [];

  for (let i = 0; i < count; i++) {
    const start = performance.now();
    await fn();
    latencies.push(performance.now() - start);
  }

  const totalMs = latencies.reduce((a, b) => a + b, 0);
  const minMs = Math.min(...latencies);
  const maxMs = Math.max(...latencies);

  return {
    endpoint: label,
    requests: count,
    totalMs: round(totalMs),
    avgMs: round(totalMs / count),
    minMs: round(minMs),
    maxMs: round(maxMs),
    rps: round((count / totalMs) * 1000),
  };
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

function post(path: string, body: unknown, token?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function get(path: string, token: string) {
  return fetch(`${BASE_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function main() {
  // Pick a random seeded user
  const user = await prisma.user.findFirst({ orderBy: { createdAt: "asc" }, skip: Math.floor(Math.random() * 1000) });
  if (!user) {
    console.error("No users found. Run the seed script first.");
    process.exit(1);
  }

  console.log(`Using user: ${user.email}`);

  // Login to get token
  const loginRes = await post("/auth/login", { email: user.email, password: "password123" });
  const { token } = (await loginRes.json()) as { token: string };
  if (!token) {
    console.error("Login failed. Is the server running?");
    process.exit(1);
  }

  const results: BenchmarkResult[] = [];

  // 1. POST /auth/login
  console.log("Benchmarking POST /auth/login (500 requests)...");
  results.push(await bench("POST /auth/login", 500, () =>
    post("/auth/login", { email: user.email, password: "password123" }),
  ));

  // 2. GET /posts (cold cache)
  console.log("Benchmarking GET /posts - cold cache (500 requests)...");
  results.push(await bench("GET /posts (cold)", 500, () => get("/posts", token)));

  // 3. GET /posts (warm cache)
  console.log("Benchmarking GET /posts - warm cache (500 requests)...");
  results.push(await bench("GET /posts (warm)", 500, () => get("/posts", token)));

  // 4. POST /posts (create)
  console.log("Benchmarking POST /posts (200 requests)...");
  let postCounter = 0;
  results.push(await bench("POST /posts", 200, () =>
    post("/posts", { title: `Bench post ${++postCounter}`, content: "Benchmark content" }, token),
  ));

  // 5. GET /posts/:id (single post)
  const userPosts = await prisma.post.findMany({ where: { authorId: user.id }, take: 1 });
  const postId = userPosts[0]?.id;
  if (!postId) {
    console.error("No posts found for user.");
    process.exit(1);
  }

  console.log("Benchmarking GET /posts/:id (500 requests)...");
  results.push(await bench("GET /posts/:id", 500, () => get(`/posts/${postId}`, token)));

  // Generate result.md
  const userCount = await prisma.user.count();
  const date = new Date().toISOString();

  let md = `# Benchmark Results\n\n`;
  md += `**Date:** ${date}\n`;
  md += `**Users in DB:** ${userCount.toLocaleString()}\n`;
  md += `**Environment:** Bun + Prisma + PostgreSQL + Redis (Docker)\n\n`;
  md += `| Endpoint | Requests | Total (ms) | Avg (ms) | Min (ms) | Max (ms) | Req/s |\n`;
  md += `|---|---|---|---|---|---|---|\n`;

  for (const r of results) {
    md += `| ${r.endpoint} | ${r.requests} | ${r.totalMs} | ${r.avgMs} | ${r.minMs} | ${r.maxMs} | ${r.rps} |\n`;
  }

  const resultPath = new URL("../result.md", import.meta.url).pathname;
  // On Windows, remove leading slash from /D:/...
  const filePath = process.platform === "win32" && resultPath.match(/^\/[A-Z]:/)
    ? resultPath.slice(1)
    : resultPath;
  await Bun.write(filePath, md);

  console.log(`\nResults written to result.md`);
  console.log(md);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
