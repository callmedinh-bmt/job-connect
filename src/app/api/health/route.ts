import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { moduleLogger } from "@/lib/logger";
import { redis } from "@/lib/redis";

export const dynamic = "force-dynamic";

const log = moduleLogger("health");
const CHECK_TIMEOUT_MS = 2_000;

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([
            promise,
            new Promise<never>((_resolve, reject) => {
                timer = setTimeout(() => reject(new Error("health check timeout")), ms);
            }),
        ]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

async function checkDb(): Promise<"ok" | "error"> {
    try {
        await withTimeout(pool.query("select 1"), CHECK_TIMEOUT_MS);
        return "ok";
    } catch (e) {
        log.error({ err: e instanceof Error ? e.message : String(e) }, "database health check failed");
        return "error";
    }
}

async function checkRedis(): Promise<"ok" | "error"> {
    try {
        const pong = await withTimeout(redis.ping(), CHECK_TIMEOUT_MS);
        return pong === "PONG" ? "ok" : "error";
    } catch (e) {
        log.warn({ err: e instanceof Error ? e.message : String(e) }, "redis health check failed");
        return "error";
    }
}

export async function GET() {
    const [dbStatus, redisStatus] = await Promise.all([checkDb(), checkRedis()]);

    const status = dbStatus === "error" ? "error" : redisStatus === "ok" ? "ok" : "degraded";
    const httpStatus = dbStatus === "ok" ? 200 : 503;

    return NextResponse.json(
        {
            status,
            db: dbStatus,
            redis: redisStatus,
            time: new Date().toISOString(),
        },
        {
            status: httpStatus,
            headers: { "Cache-Control": "no-store" },
        },
    );
}
