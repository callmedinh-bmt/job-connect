import "dotenv/config";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Worker, type Job } from "bullmq";
import { pool } from "@/lib/db";
import { parseEnv } from "@/lib/env";
import { moduleLogger } from "@/lib/logger";
import { getQueue, redisConnection } from "@/lib/queue";
import { QUEUE_NAME, RETRY, type JobMap, type JobName } from "@/lib/queue/jobs";
import {
    handleEmbedChallenge,
    handleEmbedProfile,
    handleMatchCompute,
    handleMatchRecomputeChallenge,
} from "./handlers/ai";
import { handleExportExcel } from "./handlers/export";
import { handleMailSend } from "./handlers/mail";
import { handleRetentionPurge } from "./handlers/retention";
import { handleSchedulerTick } from "./handlers/scheduler";

const log = moduleLogger("worker");

const ALIVE_FILE = process.env.WORKER_HEALTH_FILE ?? "/tmp/worker-alive";
const HEALTHCHECK_INTERVAL_MS = 15_000;
const SCHEDULER_INTERVAL_MS = 60_000;
const WORKER_MAX_CONCURRENCY = 8;

/** Giới hạn số job chạy đồng thời theo từng loại để tránh quá tải CPU/RAM (đặc biệt với AI model và Excel). */
const JOB_CONCURRENCY: Record<JobName, number> = {
    "mail.send": 5,
    "scheduler.tick": 1,
    "embed.profile": 2,
    "embed.challenge": 2,
    "match.compute": 2,
    "match.recompute-challenge": 1,
    "export.excel": 2,
    "retention.purge": 1,
};

class Semaphore {
    private active = 0;
    private readonly waitQueue: Array<() => void> = [];

    constructor(private readonly limit: number) {}

    async acquire(): Promise<void> {
        if (this.active < this.limit) {
            this.active += 1;
            return;
        }
        await new Promise<void>((resolve) => this.waitQueue.push(resolve));
    }

    release(): void {
        const next = this.waitQueue.shift();
        if (next) {
            next();
        } else {
            this.active = Math.max(0, this.active - 1);
        }
    }
}

const semaphores: Record<JobName, Semaphore> = {
    "mail.send": new Semaphore(JOB_CONCURRENCY["mail.send"]),
    "scheduler.tick": new Semaphore(JOB_CONCURRENCY["scheduler.tick"]),
    "embed.profile": new Semaphore(JOB_CONCURRENCY["embed.profile"]),
    "embed.challenge": new Semaphore(JOB_CONCURRENCY["embed.challenge"]),
    "match.compute": new Semaphore(JOB_CONCURRENCY["match.compute"]),
    "match.recompute-challenge": new Semaphore(JOB_CONCURRENCY["match.recompute-challenge"]),
    "export.excel": new Semaphore(JOB_CONCURRENCY["export.excel"]),
    "retention.purge": new Semaphore(JOB_CONCURRENCY["retention.purge"]),
};

type JobHandlerMap = { [K in JobName]: (data: JobMap[K]) => Promise<unknown> };

const HANDLERS: JobHandlerMap = {
    "mail.send": (data) => handleMailSend(data),
    "scheduler.tick": () => handleSchedulerTick(),
    "embed.profile": (data) => handleEmbedProfile(data),
    "embed.challenge": (data) => handleEmbedChallenge(data),
    "match.compute": (data) => handleMatchCompute(data),
    "match.recompute-challenge": (data) => handleMatchRecomputeChallenge(data),
    "export.excel": (data) => handleExportExcel(data),
    "retention.purge": (data) => handleRetentionPurge(data),
};

function isKnownJobName(name: string): name is JobName {
    return Object.prototype.hasOwnProperty.call(HANDLERS, name);
}

/** Điều phối job theo tên trong JobMap với concurrency riêng từng loại và log đầy đủ jobId/attempt. */
export async function dispatchJob(job: Job): Promise<unknown> {
    const jobId = job.id ?? "unknown";
    const attempt = job.attemptsMade + 1;

    if (!isKnownJobName(job.name)) {
        log.warn({ jobId, jobName: job.name, attempt }, "unknown job name");
        return null;
    }

    const sem = semaphores[job.name];
    await sem.acquire();
    const started = Date.now();
    log.info({ jobId, jobName: job.name, attempt }, "job started");

    try {
        const handler = HANDLERS[job.name] as (data: unknown) => Promise<unknown>;
        const result = await handler(job.data);
        log.info({ jobId, jobName: job.name, attempt, ms: Date.now() - started }, "job completed");
        return result;
    } catch (err) {
        log.error(
            {
                jobId,
                jobName: job.name,
                attempt,
                ms: Date.now() - started,
                err: err instanceof Error ? err.message : String(err),
            },
            "job failed",
        );
        throw err;
    } finally {
        sem.release();
    }
}

/** Ghi dấu thời gian sống vào /tmp/worker-alive phục vụ healthcheck container. */
export async function writeWorkerHeartbeat(filePath: string = ALIVE_FILE): Promise<void> {
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, `${new Date().toISOString()}\n`, "utf8");
}

async function registerSchedulerJob(): Promise<void> {
    const queue = getQueue();
    await queue.upsertJobScheduler(
        "scheduler.tick",
        { every: SCHEDULER_INTERVAL_MS },
        {
            name: "scheduler.tick",
            data: {},
            opts: { ...RETRY, removeOnComplete: { age: 3600, count: 100 }, removeOnFail: false },
        },
    );
    log.info({ everyMs: SCHEDULER_INTERVAL_MS }, "scheduler.tick repeatable job registered");
}

async function main(): Promise<void> {
    parseEnv();
    await registerSchedulerJob();
    await writeWorkerHeartbeat();

    const heartbeatTimer = setInterval(() => {
        void writeWorkerHeartbeat().catch((err) => {
            log.warn({ err: err instanceof Error ? err.message : String(err) }, "heartbeat write failed");
        });
    }, HEALTHCHECK_INTERVAL_MS);
    heartbeatTimer.unref();

    const worker = new Worker(QUEUE_NAME, dispatchJob, {
        connection: redisConnection("worker"),
        concurrency: WORKER_MAX_CONCURRENCY,
    });

    worker.on("error", (err) => {
        log.error({ err: err.message }, "worker connection error");
    });

    worker.on("failed", (job, err) => {
        log.warn(
            { jobId: job?.id, jobName: job?.name, attempt: job?.attemptsMade, err: err.message },
            "job moved to failed/retry",
        );
    });

    let closing = false;
    const shutdown = async (signal: string) => {
        if (closing) return;
        closing = true;
        log.info({ signal }, "worker shutting down");
        clearInterval(heartbeatTimer);
        await worker.close().catch((err) => log.error({ err: String(err) }, "worker close error"));
        await getQueue().close().catch((err) => log.error({ err: String(err) }, "queue close error"));
        await pool.end().catch((err) => log.error({ err: String(err) }, "db pool close error"));
        log.info({ signal }, "worker stopped");
        process.exit(0);
    };

    process.on("SIGTERM", () => void shutdown("SIGTERM"));
    process.on("SIGINT", () => void shutdown("SIGINT"));

    log.info({ queue: QUEUE_NAME, concurrency: WORKER_MAX_CONCURRENCY }, "worker started");
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join("worker", "index.ts"));
if (isEntrypoint) {
    main().catch((err) => {
        log.fatal({ err: err instanceof Error ? err.message : String(err) }, "worker fatal startup error");
        process.exit(1);
    });
}
