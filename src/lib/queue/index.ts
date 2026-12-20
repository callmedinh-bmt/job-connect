import { Queue, type ConnectionOptions } from "bullmq";
import { moduleLogger } from "../logger";
import { QUEUE_NAME, RETRY, type JobMap, type JobName } from "./jobs";

const log = moduleLogger("queue");

/** Tách REDIS_URL thành tùy chọn kết nối cho BullMQ (BullMQ cần maxRetriesPerRequest = null ở worker). */
export function redisConnection(role: "producer" | "worker"): ConnectionOptions {
    const u = new URL(process.env.REDIS_URL ?? "redis://localhost:6379");
    return {
        host: u.hostname,
        port: Number(u.port || 6379),
        password: u.password ? decodeURIComponent(u.password) : undefined,
        username: u.username ? decodeURIComponent(u.username) : undefined,
        db: u.pathname.length > 1 ? Number(u.pathname.slice(1)) : 0,
        ...(role === "worker" ? { maxRetriesPerRequest: null } : { maxRetriesPerRequest: 1, enableOfflineQueue: false }),
    };
}

type G = typeof globalThis & { __queue?: Queue };
const g = globalThis as G;

export function getQueue(): Queue {
    if (!g.__queue) {
        g.__queue = new Queue(QUEUE_NAME, {
            connection: redisConnection("producer"),
            defaultJobOptions: { ...RETRY, removeOnComplete: { age: 3600, count: 1000 }, removeOnFail: false },
        });
        g.__queue.on("error", (e) => log.warn({ err: e.message }, "queue error"));
    }
    return g.__queue;
}

/**
 * Đưa job vào hàng đợi. jobId cố định giúp chống trùng (idempotent).
 * Redis lỗi thì chỉ ghi log: nghiệp vụ chính không được hỏng vì hàng đợi.
 */
export async function enqueue<N extends JobName>(
    name: N,
    data: JobMap[N],
    opts: { jobId?: string; delay?: number } = {},
): Promise<boolean> {
    try {
        await getQueue().add(name, data, { jobId: opts.jobId?.replaceAll(":", "_"), delay: opts.delay });
        return true;
    } catch (e) {
        log.error({ job: name, err: (e as Error).message }, "enqueue failed");
        return false;
    }
}
