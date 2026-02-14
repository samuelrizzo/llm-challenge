import { prisma } from './db';
import { cacheGet, cacheSet, cacheDel, cacheKeyUserPosts, cacheKeyPost } from './redis';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'secret';
const PORT = parseInt(process.env.PORT || '3000');

interface UserPayload {
  userId: string;
  email: string;
}

function sendJson(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function parseBody<T>(req: Request): Promise<T> {
  return await req.json();
}

function getAuthHeader(req: Request): string | null {
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return null;
  return auth.slice(7);
}

function verifyToken(token: string): UserPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as UserPayload;
  } catch {
    return null;
  }
}

function requireAuth(req: Request): UserPayload | Response {
  const token = getAuthHeader(req);
  if (!token) {
    return sendJson({ error: 'Missing authorization token' }, 401);
  }
  const payload = verifyToken(token);
  if (!payload) {
    return sendJson({ error: 'Invalid token' }, 401);
  }
  return payload;
}

const router = async (req: Request): Promise<Response> => {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;

  try {
    if (method === 'POST' && path === '/auth/register') {
      const { email, password, name } = await parseBody<{ email: string; password: string; name: string }>(req);
      
      if (!email || !password || !name) {
        return sendJson({ error: 'Missing required fields' }, 400);
      }

      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        return sendJson({ error: 'Email already registered' }, 400);
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const user = await prisma.user.create({
        data: { email, password: hashedPassword, name },
        select: { id: true, email: true, name: true, createdAt: true },
      });

      return sendJson({ user }, 201);
    }

    if (method === 'POST' && path === '/auth/login') {
      const { email, password } = await parseBody<{ email: string; password: string }>(req);

      if (!email || !password) {
        return sendJson({ error: 'Missing credentials' }, 400);
      }

      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) {
        return sendJson({ error: 'Invalid credentials' }, 401);
      }

      const valid = await bcrypt.compare(password, user.password);
      if (!valid) {
        return sendJson({ error: 'Invalid credentials' }, 401);
      }

      const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '24h' });
      return sendJson({ token });
    }

    const auth = requireAuth(req);
    if (auth instanceof Response) return auth;

    if (method === 'GET' && path === '/posts') {
      const cacheKey = cacheKeyUserPosts(auth.userId);
      const cached = await cacheGet<{ posts: unknown[] }>(cacheKey);
      if (cached) {
        return sendJson(cached);
      }

      const posts = await prisma.post.findMany({
        where: { authorId: auth.userId },
        orderBy: { createdAt: 'desc' },
      });
      const result = { posts };
      await cacheSet(cacheKey, result, 60);
      return sendJson(result);
    }

    if (method === 'GET' && path.match(/^\/posts\/[\w-]+$/)) {
      const id = path.split('/')[2];
      const cacheKey = cacheKeyPost(id);
      const cached = await cacheGet<{ post: unknown }>(cacheKey);
      if (cached) {
        return sendJson(cached);
      }

      const post = await prisma.post.findFirst({ where: { id, authorId: auth.userId } });
      if (!post) {
        return sendJson({ error: 'Post not found' }, 404);
      }
      const result = { post };
      await cacheSet(cacheKey, result, 60);
      return sendJson(result);
    }

    if (method === 'POST' && path === '/posts') {
      const { title, content, published } = await parseBody<{ title: string; content: string; published?: boolean }>(req);
      
      if (!title || !content) {
        return sendJson({ error: 'Missing required fields' }, 400);
      }

      const post = await prisma.post.create({
        data: {
          title,
          content,
          published: published ?? false,
          authorId: auth.userId,
        },
      });

      await cacheDel(cacheKeyUserPosts(auth.userId));
      return sendJson({ post }, 201);
    }

    if (method === 'PUT' && path.match(/^\/posts\/[\w-]+$/)) {
      const id = path.split('/')[2];
      const { title, content, published } = await parseBody<{ title?: string; content?: string; published?: boolean }>(req);

      const existing = await prisma.post.findFirst({ where: { id, authorId: auth.userId } });
      if (!existing) {
        return sendJson({ error: 'Post not found' }, 404);
      }

      const post = await prisma.post.update({
        where: { id },
        data: { ...(title && { title }), ...(content && { content }), ...(published !== undefined && { published }) },
      });

      await cacheDel(cacheKeyUserPosts(auth.userId));
      await cacheDel(cacheKeyPost(id));
      return sendJson({ post });
    }

    if (method === 'DELETE' && path.match(/^\/posts\/[\w-]+$/)) {
      const id = path.split('/')[2];

      const existing = await prisma.post.findFirst({ where: { id, authorId: auth.userId } });
      if (!existing) {
        return sendJson({ error: 'Post not found' }, 404);
      }

      await prisma.post.delete({ where: { id } });

      await cacheDel(cacheKeyUserPosts(auth.userId));
      await cacheDel(cacheKeyPost(id));
      return sendJson({ message: 'Post deleted' });
    }

    return sendJson({ error: 'Not found' }, 404);
  } catch (error) {
    console.error(error);
    return sendJson({ error: 'Internal server error' }, 500);
  }
};

Bun.serve({
  port: PORT,
  fetch: router,
});

console.log(`Server running on http://localhost:${PORT}`);
