import { prisma } from "./db";
import { register, login } from "./routes/auth";
import { posts } from "./routes/posts";

type RouteHandler = (req: Request, ...args: string[]) => Promise<Response>;

interface Route {
  pattern: RegExp;
  method: string;
  handler: RouteHandler;
  paramNames: string[];
}

function createRoute(
  path: string,
  method: string,
  handler: RouteHandler
): Route {
  const paramNames: string[] = [];
  const pattern = path.replace(/:([^/]+)/g, (_, name) => {
    paramNames.push(name);
    return "([^/]+)";
  });

  return {
    pattern: new RegExp(`^${pattern}$`),
    method,
    handler,
    paramNames,
  };
}

const routes: Route[] = [
  createRoute("/auth/register", "POST", register),
  createRoute("/auth/login", "POST", login),
  createRoute("/posts", "GET", posts.list),
  createRoute("/posts/:id", "GET", posts.get),
  createRoute("/posts", "POST", posts.create),
  createRoute("/posts/:id", "PUT", posts.update),
  createRoute("/posts/:id", "DELETE", posts.delete),
];

function matchRoute(
  url: URL,
  method: string
): { handler: RouteHandler; params: string[] } | null {
  const pathname = url.pathname;

  for (const route of routes) {
    if (route.method !== method) continue;

    const match = pathname.match(route.pattern);
    if (match) {
      const params = match.slice(1);
      return { handler: route.handler, params };
    }
  }

  return null;
}

const PORT = parseInt(process.env.PORT || "3000");

console.log(`🚀 Server running on port ${PORT}`);

export default {
  port: PORT,
  fetch: async (req: Request) => {
    const url = new URL(req.url);

    // CORS headers
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    };

    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    const matched = matchRoute(url, req.method);

    if (!matched) {
      return new Response(JSON.stringify({ error: "Not found" }), {
        status: 404,
        headers: { ...headers, "Content-Type": "application/json" },
      });
    }

    try {
      const response = await matched.handler(req, ...matched.params);

      // Add CORS headers to response
      const newHeaders = new Headers(response.headers);
      Object.entries(headers).forEach(([key, value]) => {
        newHeaders.set(key, value);
      });

      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: newHeaders,
      });
    } catch (error) {
      console.error("Unhandled error:", error);
      return new Response(JSON.stringify({ error: "Internal server error" }), {
        status: 500,
        headers: { ...headers, "Content-Type": "application/json" },
      });
    }
  },
};
