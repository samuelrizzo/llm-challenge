import Redis from "ioredis";

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";

export const redis = new Redis(REDIS_URL);

export async function get<T>(key: string): Promise<T | null> {
  const value = await redis.get(key);
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

export async function set<T>(
  key: string,
  value: T,
  ttlSeconds: number = 60
): Promise<void> {
  await redis.setex(key, ttlSeconds, JSON.stringify(value));
}

export async function del(key: string): Promise<void> {
  await redis.del(key);
}

export async function delPattern(pattern: string): Promise<void> {
  const keys = await redis.keys(pattern);
  if (keys.length > 0) {
    await redis.del(...keys);
  }
}
