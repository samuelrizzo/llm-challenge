import { PrismaClient } from '@prisma/client';
import { writeFileSync } from 'fs';

const prisma = new PrismaClient();

const BASE_URL = process.env.API_URL || 'http://localhost:3000';
const TOTAL_USERS = 10000;

interface BenchmarkResult {
  endpoint: string;
  requests: number;
  totalMs: number;
  avgMs: number;
  minMs: number;
  maxMs: number;
  reqPerSec: number;
}

function sendJson(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function makeRequest(method: string, path: string, body?: unknown, token?: string): Promise<{ status: number; data: unknown; latencyMs: number }> {
  const start = performance.now();
  
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const latencyMs = performance.now() - start;
  const data = await res.json();
  return { status: res.status, data, latencyMs };
}

async function benchmark(
  name: string,
  method: string,
  path: string,
  body?: unknown,
  token?: string,
  requests: number = 500
): Promise<BenchmarkResult> {
  const latencies: number[] = [];
  
  for (let i = 0; i < requests; i++) {
    const { latencyMs } = await makeRequest(method, path, body, token);
    latencies.push(latencyMs);
  }

  const totalMs = latencies.reduce((a, b) => a + b, 0);
  const avgMs = totalMs / requests;
  const minMs = Math.min(...latencies);
  const maxMs = Math.max(...latencies);
  const reqPerSec = (requests / totalMs) * 1000;

  return {
    endpoint: name,
    requests,
    totalMs: Math.round(totalMs * 100) / 100,
    avgMs: Math.round(avgMs * 100) / 100,
    minMs: Math.round(minMs * 100) / 100,
    maxMs: Math.round(maxMs * 100) / 100,
    reqPerSec: Math.round(reqPerSec * 100) / 100,
  };
}

async function getRandomUser() {
  const offset = Math.floor(Math.random() * (TOTAL_USERS - 1));
  const user = await prisma.user.findFirst({
    select: { id: true, email: true },
    skip: offset,
    take: 1,
  });
  if (!user) throw new Error('No users found');
  return user;
}

async function runBenchmark() {
  console.log('🔬 Starting benchmark...\n');

  const randomUser = await getRandomUser();
  console.log(`Using random user: ${randomUser.email} (${randomUser.id})\n`);

  console.log('1. Benchmarking POST /auth/login (500 requests)...');
  const loginResult = await benchmark(
    'POST /auth/login',
    'POST',
    '/auth/login',
    { email: randomUser.email, password: 'password' },
    undefined,
    500
  );

  const { data: loginData } = await makeRequest(
    'POST',
    '/auth/login',
    { email: randomUser.email, password: 'password' }
  );
  const token = (loginData as { token: string }).token;

  console.log('2. Benchmarking GET /posts (cold cache, 500 requests)...');
  const coldPostsResult = await benchmark(
    'GET /posts (cold)',
    'GET',
    '/posts',
    undefined,
    token,
    500
  );

  console.log('3. Benchmarking GET /posts (warm cache, 500 requests)...');
  const warmPostsResult = await benchmark(
    'GET /posts (warm)',
    'GET',
    '/posts',
    undefined,
    token,
    500
  );

  console.log('4. Benchmarking POST /posts (200 requests)...');
  const createPostResult = await benchmark(
    'POST /posts',
    'POST',
    '/posts',
    { title: 'Benchmark Post', content: 'Content for benchmark' },
    token,
    200
  );

  const { data: postData } = await makeRequest('POST', '/posts', { title: 'Test Post', content: 'Test content' }, token);
  const postId = (postData as { post: { id: string } }).post.id;

  console.log('5. Benchmarking GET /posts/:id (500 requests)...');
  const getPostResult = await benchmark(
    'GET /posts/:id',
    'GET',
    `/posts/${postId}`,
    undefined,
    token,
    500
  );

  const results: BenchmarkResult[] = [
    loginResult,
    coldPostsResult,
    warmPostsResult,
    createPostResult,
    getPostResult,
  ];

  console.log('\n📊 Benchmark Results:');
  console.log('─'.repeat(90));
  console.log('| Endpoint                    | Requests | Total(ms) | Avg(ms)  | Min(ms)  | Max(ms)  | Req/s   |');
  console.log('─'.repeat(90));
  
  for (const r of results) {
    console.log(
      `| ${r.endpoint.padEnd(27)} | ${r.requests.toString().padStart(8)} | ${r.totalMs.toString().padStart(9)} | ${r.avgMs.toString().padStart(8)} | ${r.minMs.toString().padStart(8)} | ${r.maxMs.toString().padStart(8)} | ${r.reqPerSec.toString().padStart(7)} |`
    );
  }
  console.log('─'.repeat(90));

  const timestamp = new Date().toISOString();
  const markdown = `# Benchmark Results

**Date:** ${timestamp}
**Users in DB:** ${TOTAL_USERS}
**Environment:** Bun + Prisma + PostgreSQL + Redis (Docker)

| Endpoint | Requests | Total (ms) | Avg (ms) | Min (ms) | Max (ms) | Req/s |
|---|---|---|---|---|---|---|
${results.map(r => `| ${r.endpoint} | ${r.requests} | ${r.totalMs} | ${r.avgMs} | ${r.minMs} | ${r.maxMs} | ${r.reqPerSec} |`).join('\n')}
`;

  writeFileSync('result.md', markdown);
  console.log('\n✅ Results written to result.md');

  await prisma.$disconnect();
}

runBenchmark().catch(console.error);
