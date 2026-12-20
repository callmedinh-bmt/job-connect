import Redis from "ioredis";
import { moduleLogger } from "./logger";

const log = moduleLogger("redis");
type G = typeof globalThis & { __redis?: Redis };
const g = globalThis as G;

function create(): Redis {
    const client = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false, // Redis mất kết nối thì lệnh lỗi ngay, không treo request
        connectTimeout: 3000,
        retryStrategy: (n) => Math.min(n * 500, 5000),
    });
    client.on("error", (e) => log.warn({ err: e.message }, "redis error"));
    return client;
}

export const redis: Redis = g.__redis ?? (g.__redis = create());

/** Đọc cache; Redis lỗi thì coi như không có cache. */
export async function cacheGet<T>(key: string): Promise<T | null> {
    try {
        const v = await redis.get(key);
        return v ? (JSON.parse(v) as T) : null;
    } catch (e) {
        log.warn({ key, err: (e as Error).message }, "cache get failed");
        return null;
    }
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    try {
        await redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
    } catch (e) {
        log.warn({ key, err: (e as Error).message }, "cache set failed");
    }
}

/** Xóa theo tiền tố bằng SCAN (không dùng KEYS để khỏi chặn Redis). */
export async function cacheDelPrefix(prefix: string): Promise<void> {
    try {
        let cursor = "0";
        do {
            const [next, keys] = await redis.scan(cursor, "MATCH", `${prefix}*`, "COUNT", 200);
            cursor = next;
            if (keys.length) await redis.del(...keys);
        } while (cursor !== "0");
    } catch (e) {
        log.warn({ prefix, err: (e as Error).message }, "cache invalidate failed");
    }
}

/** Cache-aside: có thì trả, không thì tính và lưu với TTL. */
export async function cached<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
    const hit = await cacheGet<T>(key);
    if (hit !== null) return hit;
    const value = await loader();
    await cacheSet(key, value, ttlSeconds);
    return value;
}

/**
 * Giới hạn tần suất theo cửa sổ cố định. Redis lỗi thì cho qua (fail-open)
 * để không khóa người dùng vì sự cố hạ tầng.
 */
export async function rateLimit(
    bucket: string,
    identity: string,
    limit: number,
    windowSeconds: number,
): Promise<{ ok: boolean; remaining: number; retryAfter: number }> {
    if (process.env.RATE_LIMIT_DISABLED === "true") return { ok: true, remaining: limit, retryAfter: 0 };
    const key = `rl:${bucket}:${identity}`;
    try {
        const count = await redis.incr(key);
        if (count === 1) await redis.expire(key, windowSeconds);
        const ttl = await redis.ttl(key);
        return { ok: count <= limit, remaining: Math.max(0, limit - count), retryAfter: ttl > 0 ? ttl : windowSeconds };
    } catch (e) {
        log.warn({ bucket, err: (e as Error).message }, "rate limit unavailable, fail-open");
        return { ok: true, remaining: limit, retryAfter: 0 };
    }
}
