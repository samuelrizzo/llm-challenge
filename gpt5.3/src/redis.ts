import Redis from "ioredis";

const redisUrl = Bun.env.REDIS_URL ?? "redis://localhost:6379";

const redis = new Redis(redisUrl, {
  maxRetriesPerRequest: 1
});

redis.on("error", (error) => {
  console.error("Redis error", error.message);
});

export async function redisGetJson<T>(key: string): Promise<T | null> {
  try {
    const rawValue = await redis.get(key);
    if (!rawValue) {
      return null;
    }

    return JSON.parse(rawValue) as T;
  } catch {
    return null;
  }
}

export async function redisSetJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  try {
    await redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
  } catch {
    return;
  }
}

export async function redisDel(...keys: string[]): Promise<void> {
  if (keys.length === 0) {
    return;
  }

  try {
    await redis.del(...keys);
  } catch {
    return;
  }
}

export async function closeRedis(): Promise<void> {
  try {
    await redis.quit();
  } catch {
    redis.disconnect();
  }
}
