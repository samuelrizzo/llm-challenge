import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { cacheGet, cacheSet, cacheDel } from "./redis";

const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || "changeme";
const PORT = Number(process.env.PORT) || 3000;

// --- Helpers ---

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function error(message: string, status: number) {
  return json({ error: message }, status);
}

async function parseBody(req: Request) {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

function getUserIdFromToken(req: Request): string | null {
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  try {
    const payload = jwt.verify(auth.slice(7), JWT_SECRET) as { userId: string };
    return payload.userId;
  } catch {
    return null;
  }
}

// --- Route matching ---

type Handler = (req: Request, params: Record<string, string>) => Promise<Response> | Response;

interface Route {
  method: string;
  pattern: URLPattern;
  handler: Handler;
}

const routes: Route[] = [];

function addRoute(method: string, path: string, handler: Handler) {
  routes.push({
    method,
    pattern: new URLPattern({ pathname: path }),
    handler,
  });
}

function matchRoute(req: Request): { handler: Handler; params: Record<string, string> } | null {
  for (const route of routes) {
    if (route.method !== req.method) continue;
    const match = route.pattern.exec(req.url);
    if (match) {
      const params: Record<string, string> = {};
      for (const [key, value] of Object.entries(match.pathname.groups)) {
        if (value !== undefined) params[key] = value;
      }
      return { handler: route.handler, params };
    }
  }
  return null;
}

// --- Auth middleware wrapper ---

function auth(handler: (req: Request, params: Record<string, string>, userId: string) => Promise<Response> | Response): Handler {
  return async (req, params) => {
    const userId = getUserIdFromToken(req);
    if (!userId) return error("Unauthorized", 401);
    return handler(req, params, userId);
  };
}

// --- Auth routes ---

addRoute("POST", "/auth/register", async (req) => {
  const body = await parseBody(req);
  if (!body?.email || !body?.password || !body?.name) {
    return error("Missing email, password, or name", 400);
  }

  const existing = await prisma.user.findUnique({ where: { email: body.email } });
  if (existing) return error("Email already registered", 409);

  const hashed = await bcrypt.hash(body.password, 10);
  const user = await prisma.user.create({
    data: { email: body.email, password: hashed, name: body.name },
    select: { id: true, email: true, name: true, createdAt: true },
  });

  return json(user, 201);
});

addRoute("POST", "/auth/login", async (req) => {
  const body = await parseBody(req);
  if (!body?.email || !body?.password) {
    return error("Missing email or password", 400);
  }

  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user || !(await bcrypt.compare(body.password, user.password))) {
    return error("Invalid credentials", 401);
  }

  const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: "7d" });
  return json({ token });
});

// --- Post routes ---

addRoute("GET", "/posts", auth(async (_req, _params, userId) => {
  const cacheKey = `posts:user:${userId}`;
  const cached = await cacheGet(cacheKey);
  if (cached) return json(cached);

  const posts = await prisma.post.findMany({
    where: { authorId: userId },
    orderBy: { createdAt: "desc" },
  });
  await cacheSet(cacheKey, posts, 60);
  return json(posts);
}));

addRoute("GET", "/posts/:id", auth(async (_req, params, userId) => {
  const cacheKey = `post:${params.id}`;
  const cached = await cacheGet(cacheKey);
  if (cached) {
    const post = cached as { authorId: string };
    if (post.authorId !== userId) return error("Forbidden", 403);
    return json(cached);
  }

  const post = await prisma.post.findUnique({ where: { id: params.id } });
  if (!post) return error("Post not found", 404);
  if (post.authorId !== userId) return error("Forbidden", 403);
  await cacheSet(cacheKey, post, 60);
  return json(post);
}));

addRoute("POST", "/posts", auth(async (req, _params, userId) => {
  const body = await parseBody(req);
  if (!body?.title || !body?.content) {
    return error("Missing title or content", 400);
  }

  const post = await prisma.post.create({
    data: {
      title: body.title,
      content: body.content,
      published: body.published ?? false,
      authorId: userId,
    },
  });
  await cacheDel(`posts:user:${userId}`);
  return json(post, 201);
}));

addRoute("PUT", "/posts/:id", auth(async (req, params, userId) => {
  const post = await prisma.post.findUnique({ where: { id: params.id } });
  if (!post) return error("Post not found", 404);
  if (post.authorId !== userId) return error("Forbidden", 403);

  const body = await parseBody(req);
  if (!body) return error("Invalid body", 400);

  const updated = await prisma.post.update({
    where: { id: params.id },
    data: {
      ...(body.title !== undefined && { title: body.title }),
      ...(body.content !== undefined && { content: body.content }),
      ...(body.published !== undefined && { published: body.published }),
    },
  });
  await cacheDel(`post:${params.id}`, `posts:user:${userId}`);
  return json(updated);
}));

addRoute("DELETE", "/posts/:id", auth(async (_req, params, userId) => {
  const post = await prisma.post.findUnique({ where: { id: params.id } });
  if (!post) return error("Post not found", 404);
  if (post.authorId !== userId) return error("Forbidden", 403);

  await prisma.post.delete({ where: { id: params.id } });
  await cacheDel(`post:${params.id}`, `posts:user:${userId}`);
  return json({ message: "Post deleted" });
}));

// --- Server ---

Bun.serve({
  port: PORT,
  async fetch(req) {
    const matched = matchRoute(req);
    if (!matched) return error("Not found", 404);
    try {
      return await matched.handler(req, matched.params);
    } catch (e) {
      console.error(e);
      return error("Internal server error", 500);
    }
  },
});

console.log(`Server running on http://localhost:${PORT}`);
