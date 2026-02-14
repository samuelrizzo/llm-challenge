import { PrismaClient } from "@prisma/client";
import { closeRedis, redisDel } from "../src/redis";

const prisma = new PrismaClient();

const API_URL = Bun.env.API_URL ?? "http://localhost:3000";
const SEED_PASSWORD = Bun.env.SEED_PASSWORD ?? "password123";

type BenchmarkResult = {
  endpoint: string;
  requests: number;
  totalMs: number;
  avgMs: number;
  minMs: number;
  maxMs: number;
  reqPerSec: number;
};

async function expectStatus(response: Response, expectedStatuses: number[]): Promise<void> {
  if (expectedStatuses.includes(response.status)) {
    return;
  }

  const body = await response.text();
  throw new Error(`Unexpected status ${response.status}: ${body}`);
}

async function runScenario(
  endpoint: string,
  requests: number,
  operation: (index: number) => Promise<void>
): Promise<BenchmarkResult> {
  const latencies: number[] = [];
  const scenarioStart = performance.now();

  for (let index = 0; index < requests; index += 1) {
    const start = performance.now();
    await operation(index);
    latencies.push(performance.now() - start);
  }

  const totalMs = performance.now() - scenarioStart;
  const minMs = Math.min(...latencies);
  const maxMs = Math.max(...latencies);
  const avgMs = totalMs / requests;
  const reqPerSec = requests / (totalMs / 1000);

  return {
    endpoint,
    requests,
    totalMs,
    avgMs,
    minMs,
    maxMs,
    reqPerSec
  };
}

function format(n: number): string {
  return n.toFixed(2);
}

async function login(email: string): Promise<string> {
  const response = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: SEED_PASSWORD })
  });

  await expectStatus(response, [200]);
  const body = (await response.json()) as { token: string };
  return body.token;
}

async function main(): Promise<void> {
  const usersInDb = await prisma.user.count();
  if (usersInDb === 0) {
    throw new Error("No users found. Run `bun prisma/seed.ts` first.");
  }

  const randomOffset = Math.floor(Math.random() * usersInDb);
  const randomUser = await prisma.user.findFirst({
    orderBy: { id: "asc" },
    skip: randomOffset,
    take: 1,
    select: { id: true, email: true }
  });

  if (!randomUser) {
    throw new Error("Could not load a seeded user.");
  }

  const results: BenchmarkResult[] = [];

  const token = await login(randomUser.email);
  const authHeaders = {
    authorization: `Bearer ${token}`
  };

  results.push(
    await runScenario("POST /auth/login", 500, async () => {
      await login(randomUser.email);
    })
  );

  await redisDel(`posts:user:${randomUser.id}`);
  results.push(
    await runScenario("GET /posts (cold)", 500, async () => {
      const response = await fetch(`${API_URL}/posts`, {
        method: "GET",
        headers: authHeaders
      });
      await expectStatus(response, [200]);
      await response.arrayBuffer();
    })
  );

  results.push(
    await runScenario("GET /posts (warm)", 500, async () => {
      const response = await fetch(`${API_URL}/posts`, {
        method: "GET",
        headers: authHeaders
      });
      await expectStatus(response, [200]);
      await response.arrayBuffer();
    })
  );

  let samplePostId: number | null = null;

  results.push(
    await runScenario("POST /posts", 200, async (index) => {
      const response = await fetch(`${API_URL}/posts`, {
        method: "POST",
        headers: {
          ...authHeaders,
          "content-type": "application/json"
        },
        body: JSON.stringify({
          title: `Benchmark Post ${index + 1}`,
          content: `Generated during benchmark run ${Date.now()}`,
          published: false
        })
      });

      await expectStatus(response, [201]);
      const body = (await response.json()) as { id: number };
      if (samplePostId === null) {
        samplePostId = body.id;
      }
    })
  );

  if (samplePostId === null) {
    throw new Error("Could not create sample post for GET /posts/:id benchmark.");
  }

  await redisDel(`posts:item:${samplePostId}`);
  results.push(
    await runScenario("GET /posts/:id", 500, async () => {
      const response = await fetch(`${API_URL}/posts/${samplePostId}`, {
        method: "GET",
        headers: authHeaders
      });
      await expectStatus(response, [200]);
      await response.arrayBuffer();
    })
  );

  const lines: string[] = [
    "# Benchmark Results",
    "",
    `**Date:** ${new Date().toISOString()}`,
    `**Users in DB:** ${usersInDb.toLocaleString()}`,
    "**Environment:** Bun + Prisma + PostgreSQL + Redis (Docker)",
    "",
    "| Endpoint | Requests | Total (ms) | Avg (ms) | Min (ms) | Max (ms) | Req/s |",
    "|---|---|---|---|---|---|---|"
  ];

  for (const result of results) {
    lines.push(
      `| ${result.endpoint} | ${result.requests} | ${format(result.totalMs)} | ${format(result.avgMs)} | ${format(result.minMs)} | ${format(result.maxMs)} | ${format(result.reqPerSec)} |`
    );
  }

  await Bun.write("result.md", `${lines.join("\n")}\n`);

  console.log("Benchmark complete. Wrote result.md");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeRedis();
    await prisma.$disconnect();
  });
