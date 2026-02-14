import { PrismaClient } from "@prisma/client";
import jwt from "jsonwebtoken";
import { redisDel, redisGetJson, redisSetJson } from "./redis";

const prisma = new PrismaClient();

const PORT = Number(Bun.env.PORT ?? 3000);
const envJwtSecret = Bun.env.JWT_SECRET;

if (!envJwtSecret) {
  throw new Error("JWT_SECRET is required");
}

const JWT_SECRET: string = envJwtSecret;
const POSTS_CACHE_TTL_SECONDS = 60;

function userPostsCacheKey(userId: number): string {
  return `posts:user:${userId}`;
}

function postCacheKey(postId: number): string {
  return `posts:item:${postId}`;
}

type JwtPayload = {
  userId: number;
};

type RegisterBody = {
  email?: string;
  name?: string;
  password?: string;
};

type LoginBody = {
  email?: string;
  password?: string;
};

type CreatePostBody = {
  title?: string;
  content?: string;
  published?: boolean;
};

type UpdatePostBody = {
  title?: string;
  content?: string;
  published?: boolean;
};

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

async function readJson<T>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

function getPostId(pathname: string): number | null {
  const match = pathname.match(/^\/posts\/(\d+)$/);
  if (!match) {
    return null;
  }

  return Number(match[1]);
}

function getUserIdFromAuthHeader(req: Request): number | null {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.slice("Bearer ".length).trim();

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (typeof payload !== "object" || payload === null || !("userId" in payload)) {
      return null;
    }

    const { userId } = payload as JwtPayload;
    return typeof userId === "number" ? userId : null;
  } catch {
    return null;
  }
}

async function handleRegister(req: Request): Promise<Response> {
  const body = await readJson<RegisterBody>(req);
  if (!body?.email || !body.name || !body.password) {
    return json({ error: "email, name and password are required" }, 400);
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: body.email }
  });

  if (existingUser) {
    return json({ error: "email already in use" }, 409);
  }

  const hashedPassword = await Bun.password.hash(body.password, {
    algorithm: "bcrypt"
  });

  const user = await prisma.user.create({
    data: {
      email: body.email,
      name: body.name,
      password: hashedPassword
    },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
      updatedAt: true
    }
  });

  return json(user, 201);
}

async function handleLogin(req: Request): Promise<Response> {
  const body = await readJson<LoginBody>(req);
  if (!body?.email || !body.password) {
    return json({ error: "email and password are required" }, 400);
  }

  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user) {
    return json({ error: "invalid credentials" }, 401);
  }

  const isPasswordValid = await Bun.password.verify(body.password, user.password);
  if (!isPasswordValid) {
    return json({ error: "invalid credentials" }, 401);
  }

  const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: "1d" });

  return json({ token });
}

async function requireUserId(req: Request): Promise<number | null> {
  return getUserIdFromAuthHeader(req);
}

async function handleGetPosts(userId: number): Promise<Response> {
  const cacheKey = userPostsCacheKey(userId);
  const cachedPosts = await redisGetJson<unknown[]>(cacheKey);
  if (cachedPosts) {
    return json(cachedPosts);
  }

  const posts = await prisma.post.findMany({
    where: { authorId: userId },
    orderBy: { createdAt: "desc" }
  });

  await redisSetJson(cacheKey, posts, POSTS_CACHE_TTL_SECONDS);

  return json(posts);
}

async function handleGetPost(userId: number, postId: number): Promise<Response> {
  const cacheKey = postCacheKey(postId);
  const cachedPost = await redisGetJson<{ authorId: number } & Record<string, unknown>>(cacheKey);
  if (cachedPost) {
    if (cachedPost.authorId !== userId) {
      return json({ error: "forbidden" }, 403);
    }

    return json(cachedPost);
  }

  const post = await prisma.post.findUnique({ where: { id: postId } });

  if (!post) {
    return json({ error: "post not found" }, 404);
  }

  if (post.authorId !== userId) {
    return json({ error: "forbidden" }, 403);
  }

  await redisSetJson(cacheKey, post, POSTS_CACHE_TTL_SECONDS);

  return json(post);
}

async function handleCreatePost(req: Request, userId: number): Promise<Response> {
  const body = await readJson<CreatePostBody>(req);
  if (!body?.title || !body.content) {
    return json({ error: "title and content are required" }, 400);
  }

  const post = await prisma.post.create({
    data: {
      title: body.title,
      content: body.content,
      published: body.published ?? false,
      authorId: userId
    }
  });

  await redisDel(userPostsCacheKey(userId));

  return json(post, 201);
}

async function handleUpdatePost(req: Request, userId: number, postId: number): Promise<Response> {
  const existingPost = await prisma.post.findUnique({ where: { id: postId } });

  if (!existingPost) {
    return json({ error: "post not found" }, 404);
  }

  if (existingPost.authorId !== userId) {
    return json({ error: "forbidden" }, 403);
  }

  const body = await readJson<UpdatePostBody>(req);
  if (!body) {
    return json({ error: "invalid JSON body" }, 400);
  }

  const updateData: UpdatePostBody = {};
  if (typeof body.title === "string") {
    updateData.title = body.title;
  }
  if (typeof body.content === "string") {
    updateData.content = body.content;
  }
  if (typeof body.published === "boolean") {
    updateData.published = body.published;
  }

  if (Object.keys(updateData).length === 0) {
    return json({ error: "nothing to update" }, 400);
  }

  const updatedPost = await prisma.post.update({
    where: { id: postId },
    data: updateData
  });

  await redisDel(userPostsCacheKey(userId), postCacheKey(postId));

  return json(updatedPost);
}

async function handleDeletePost(userId: number, postId: number): Promise<Response> {
  const existingPost = await prisma.post.findUnique({ where: { id: postId } });

  if (!existingPost) {
    return json({ error: "post not found" }, 404);
  }

  if (existingPost.authorId !== userId) {
    return json({ error: "forbidden" }, 403);
  }

  await prisma.post.delete({ where: { id: postId } });

  await redisDel(userPostsCacheKey(userId), postCacheKey(postId));

  return new Response(null, { status: 204 });
}

const server = Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    const { method } = req;
    const { pathname } = url;

    try {
      if (method === "POST" && pathname === "/auth/register") {
        return await handleRegister(req);
      }

      if (method === "POST" && pathname === "/auth/login") {
        return await handleLogin(req);
      }

      if (pathname === "/posts" || pathname.startsWith("/posts/")) {
        const userId = await requireUserId(req);
        if (!userId) {
          return json({ error: "unauthorized" }, 401);
        }

        if (method === "GET" && pathname === "/posts") {
          return await handleGetPosts(userId);
        }

        if (method === "POST" && pathname === "/posts") {
          return await handleCreatePost(req, userId);
        }

        const postId = getPostId(pathname);
        if (!postId) {
          return json({ error: "not found" }, 404);
        }

        if (method === "GET") {
          return await handleGetPost(userId, postId);
        }

        if (method === "PUT") {
          return await handleUpdatePost(req, userId, postId);
        }

        if (method === "DELETE") {
          return await handleDeletePost(userId, postId);
        }
      }

      return json({ error: "not found" }, 404);
    } catch (error) {
      console.error(error);
      return json({ error: "internal server error" }, 500);
    }
  }
});

console.log(`Server listening on http://localhost:${server.port}`);
