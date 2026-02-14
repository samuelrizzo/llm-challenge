const API_URL = process.env.API_URL || "http://localhost:3001";

interface BenchmarkResult {
  endpoint: string;
  requests: number;
  totalMs: number;
  avgMs: number;
  minMs: number;
  maxMs: number;
  reqPerSec: number;
}

async function login(email: string, password: string): Promise<string> {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  if (!res.ok) {
    throw new Error(`Login failed: ${res.status}`);
  }

  const data = await res.json();
  return data.token;
}

async function benchmarkEndpoint(
  name: string,
  requests: number,
  makeRequest: () => Promise<Response>
): Promise<BenchmarkResult> {
  const latencies: number[] = [];
  
  console.log(`  🔄 Running ${name} (${requests} requests)...`);
  
  const start = performance.now();
  
  for (let i = 0; i < requests; i++) {
    const reqStart = performance.now();
    const res = await makeRequest();
    const reqEnd = performance.now();
    
    latencies.push(reqEnd - reqStart);
    
    if (!res.ok && res.status !== 404) {
      console.warn(`    ⚠️  Request ${i + 1} failed with status ${res.status}`);
    }
    
    // Progress indicator every 100 requests
    if ((i + 1) % 100 === 0) {
      process.stdout.write(".");
    }
  }
  
  const total = performance.now() - start;
  
  const totalMs = parseFloat(total.toFixed(2));
  const avgMs = parseFloat((total / requests).toFixed(2));
  const minMs = parseFloat(Math.min(...latencies).toFixed(2));
  const maxMs = parseFloat(Math.max(...latencies).toFixed(2));
  const reqPerSec = parseFloat((requests / (total / 1000)).toFixed(2));
  
  console.log(" Done!");
  
  return {
    endpoint: name,
    requests,
    totalMs,
    avgMs,
    minMs,
    maxMs,
    reqPerSec,
  };
}

async function runBenchmarks() {
  console.log("🚀 Starting benchmarks...\n");
  
  // Pick a random seeded user (we know users are named user_0 to user_9999)
  const randomUserIndex = Math.floor(Math.random() * 10000);
  const email = `user_${randomUserIndex}@example.com`;
  const password = "password123";
  
  console.log(`🔑 Logging in as ${email}...`);
  const token = await login(email, password);
  console.log("✅ Logged in successfully\n");
  
  // Get a random post ID for the user (we'll use a random one from the seeded data)
  // Posts are named post_{userIndex}_{postIndex}
  const postId = `post_${randomUserIndex}_0`;
  
  const results: BenchmarkResult[] = [];
  
  // 1. POST /auth/login
  results.push(
    await benchmarkEndpoint("POST /auth/login", 500, () =>
      fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      })
    )
  );
  
  // 2. GET /posts (cold cache)
  // First clear any existing cache by creating and deleting a post
  console.log("  🧹 Clearing cache for cold test...");
  await fetch(`${API_URL}/posts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`,
    },
    body: JSON.stringify({
      title: "Cache buster",
      content: "Clearing cache",
      published: false,
    }),
  });
  
  results.push(
    await benchmarkEndpoint("GET /posts (cold)", 500, () =>
      fetch(`${API_URL}/posts`, {
        headers: { "Authorization": `Bearer ${token}` },
      })
    )
  );
  
  // 3. GET /posts (warm cache)
  results.push(
    await benchmarkEndpoint("GET /posts (warm)", 500, () =>
      fetch(`${API_URL}/posts`, {
        headers: { "Authorization": `Bearer ${token}` },
      })
    )
  );
  
  // 4. POST /posts (create post)
  let postCounter = 0;
  results.push(
    await benchmarkEndpoint("POST /posts", 200, () => {
      postCounter++;
      return fetch(`${API_URL}/posts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: `Benchmark Post ${postCounter}`,
          content: "This is a benchmark post",
          published: false,
        }),
      });
    })
  );
  
  // 5. GET /posts/:id
  results.push(
    await benchmarkEndpoint("GET /posts/:id", 500, () =>
      fetch(`${API_URL}/posts/${postId}`, {
        headers: { "Authorization": `Bearer ${token}` },
      })
    )
  );
  
  return results;
}

function generateReport(results: BenchmarkResult[]): string {
  const timestamp = new Date().toISOString();
  
  let markdown = `# Benchmark Results\n\n`;
  markdown += `**Date:** ${timestamp}\n`;
  markdown += `**Users in DB:** 10,000\n`;
  markdown += `**Environment:** Bun + Prisma + PostgreSQL + Redis (Docker)\n\n`;
  markdown += `| Endpoint | Requests | Total (ms) | Avg (ms) | Min (ms) | Max (ms) | Req/s |\n`;
  markdown += `|---|---|---|---|---|---|---|\n`;
  
  for (const r of results) {
    markdown += `| ${r.endpoint} | ${r.requests} | ${r.totalMs} | ${r.avgMs} | ${r.minMs} | ${r.maxMs} | ${r.reqPerSec} |\n`;
  }
  
  return markdown;
}

async function main() {
  try {
    const results = await runBenchmarks();
    const report = generateReport(results);
    
    // Write to file
    const fs = await import("fs");
    fs.writeFileSync("result.md", report);
    
    console.log("\n" + "=".repeat(60));
    console.log("✅ Benchmark complete!");
    console.log("📝 Results written to result.md");
    console.log("\n" + report);
  } catch (error) {
    console.error("❌ Benchmark failed:", error);
    process.exit(1);
  }
}

main();
