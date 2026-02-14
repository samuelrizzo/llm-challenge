import { prisma } from "../db";
import * as cache from "../cache";
import { requireAuth, type AuthContext } from "../middleware/auth";

const CACHE_TTL = 60;

async function listPosts(req: Request, auth: AuthContext): Promise<Response> {
  try {
    const cacheKey = `posts:list:${auth.userId}`;
    const cached = await cache.get(cacheKey);
    
    if (cached) {
      return new Response(JSON.stringify({ posts: cached }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const posts = await prisma.post.findMany({
      where: { authorId: auth.userId },
      orderBy: { createdAt: "desc" },
    });

    await cache.set(cacheKey, posts, CACHE_TTL);

    return new Response(JSON.stringify({ posts }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: "Failed to fetch posts" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

async function getPost(
  req: Request,
  auth: AuthContext,
  id: string
): Promise<Response> {
  try {
    const cacheKey = `posts:${id}`;
    const cached = await cache.get(cacheKey);
    
    if (cached) {
      return new Response(JSON.stringify({ post: cached }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const post = await prisma.post.findFirst({
      where: { id, authorId: auth.userId },
    });

    if (!post) {
      return new Response(JSON.stringify({ error: "Post not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    await cache.set(cacheKey, post, CACHE_TTL);

    return new Response(JSON.stringify({ post }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: "Failed to fetch post" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

async function createPost(req: Request, auth: AuthContext): Promise<Response> {
  try {
    const body = (await req.json()) as {
      title: string;
      content: string;
      published?: boolean;
    };

    if (!body.title || !body.content) {
      return new Response(
        JSON.stringify({ error: "Title and content are required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const post = await prisma.post.create({
      data: {
        title: body.title,
        content: body.content,
        published: body.published ?? false,
        authorId: auth.userId,
      },
    });

    await cache.del(`posts:list:${auth.userId}`);

    return new Response(JSON.stringify({ post }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: "Invalid request body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
}

async function updatePost(
  req: Request,
  auth: AuthContext,
  id: string
): Promise<Response> {
  try {
    const existingPost = await prisma.post.findFirst({
      where: { id, authorId: auth.userId },
    });

    if (!existingPost) {
      return new Response(JSON.stringify({ error: "Post not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const body = (await req.json()) as Partial<{
      title: string;
      content: string;
      published: boolean;
    }>;

    const post = await prisma.post.update({
      where: { id },
      data: {
        ...(body.title !== undefined && { title: body.title }),
        ...(body.content !== undefined && { content: body.content }),
        ...(body.published !== undefined && { published: body.published }),
      },
    });

    await cache.del(`posts:${id}`);
    await cache.del(`posts:list:${auth.userId}`);

    return new Response(JSON.stringify({ post }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: "Failed to update post" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

async function deletePost(
  req: Request,
  auth: AuthContext,
  id: string
): Promise<Response> {
  try {
    const existingPost = await prisma.post.findFirst({
      where: { id, authorId: auth.userId },
    });

    if (!existingPost) {
      return new Response(JSON.stringify({ error: "Post not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    await prisma.post.delete({ where: { id } });

    await cache.del(`posts:${id}`);
    await cache.del(`posts:list:${auth.userId}`);

    return new Response(JSON.stringify({ message: "Post deleted" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: "Failed to delete post" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

export const posts = {
  list: requireAuth(listPosts),
  get: requireAuth(getPost),
  create: requireAuth(createPost),
  update: requireAuth(updatePost),
  delete: requireAuth(deletePost),
};
