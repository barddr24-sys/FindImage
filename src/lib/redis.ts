import { Redis } from "@upstash/redis";
// abc

const CACHE_PREFIX = "findimage:";
const DEFAULT_TTL_SECONDS = 180; // 3 minutes read acceleration (MongoDB remains authoritative)
const READ_TIMEOUT_MS = 1500;

export const CACHE_KEYS = {
  homeDefault: `${CACHE_PREFIX}home:default`,
  foldersAll: `${CACHE_PREFIX}folders:all`,
  folder: (slug: string) => `${CACHE_PREFIX}folder:${slug.trim().toLowerCase()}`,
  image: (id: string) => `${CACHE_PREFIX}image:${id.trim()}`,
};

let cachedClient: Redis | null | undefined;

export function isRedisConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() &&
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  );
}

export function getRedisClient(): Redis | null {
  if (cachedClient !== undefined) return cachedClient;

  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (!url || !token) {
    cachedClient = null;
    return null;
  }

  cachedClient = new Redis({ url, token });
  return cachedClient;
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const client = getRedisClient();
  if (!client) return null;

  try {
    const result = await Promise.race([
      client.get<T>(key),
      new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), READ_TIMEOUT_MS)
      ),
    ]);
    return result ?? null;
  } catch (err) {
    console.warn("[Redis cacheGet] Degrading gracefully to MongoDB:", err);
    return null;
  }
}

export async function cacheSet<T>(
  key: string,
  value: T,
  ttlSeconds = DEFAULT_TTL_SECONDS
): Promise<void> {
  const client = getRedisClient();
  if (!client) return;

  try {
    await client.set(key, value, { ex: ttlSeconds });
  } catch (err) {
    console.warn("[Redis cacheSet] Non-fatal cache write error:", err);
  }
}

export async function invalidateCache(targets?: {
  folderSlugs?: Array<string | null | undefined>;
  imageIds?: Array<string | null | undefined>;
}): Promise<void> {
  const client = getRedisClient();
  if (!client) return;

  const keys = new Set<string>([
    CACHE_KEYS.homeDefault,
    CACHE_KEYS.foldersAll,
  ]);

  if (targets?.folderSlugs) {
    for (const slug of targets.folderSlugs) {
      if (slug && slug.trim()) {
        keys.add(CACHE_KEYS.folder(slug));
      }
    }
  }

  if (targets?.imageIds) {
    for (const id of targets.imageIds) {
      if (id && id.trim()) {
        keys.add(CACHE_KEYS.image(id));
      }
    }
  }

  try {
    await client.del(...Array.from(keys));
  } catch (err) {
    console.warn("[Redis invalidateCache] Non-fatal cache invalidation error:", err);
  }
}

export async function pingRedis(): Promise<{
  configured: boolean;
  ok: boolean;
  latencyMs?: number;
  error?: string;
}> {
  const client = getRedisClient();
  if (!client) {
    return { configured: false, ok: false };
  }

  const start = Date.now();
  try {
    const pong = await client.ping();
    return {
      configured: true,
      ok: pong === "PONG",
      latencyMs: Date.now() - start,
      error: pong === "PONG" ? undefined : `Unexpected Redis reply: ${String(pong)}`,
    };
  } catch (err: unknown) {
    return {
      configured: true,
      ok: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : "Không thể kết nối Redis",
    };
  }
}

