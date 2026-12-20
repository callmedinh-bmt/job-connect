import path from "node:path";
import { afterAll, beforeAll, beforeEach } from "vitest";

// Biến môi trường cho test: database và Redis riêng, không đụng dữ liệu dev.
process.env.DATABASE_URL ??= "postgres://jobconnect:jobconnect@localhost:5432/jobconnect_test";
process.env.REDIS_URL ??= "redis://localhost:6379/15";
process.env.RATE_LIMIT_DISABLED = "true";
process.env.APP_URL ??= "http://localhost:3000";
process.env.BETTER_AUTH_SECRET ??= "test-secret-test-secret-test-secret-123456";
process.env.FILE_SIGN_SECRET ??= "test-sign-secret-test-sign-secret-12345";
process.env.SMTP_HOST ??= "localhost";
process.env.SMTP_PORT ??= "1025";
process.env.MAIL_FROM ??= "test@jobconnect.local";
process.env.STORAGE_LOCAL_DIR ??= path.resolve(process.cwd(), ".vitest/storage");
process.env.LOG_LEVEL ??= "silent";

let ready = false;

beforeAll(async () => {
    if (ready) return;
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { pool } = await import("@/lib/db");
    await migrate(drizzle(pool), { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
    ready = true;
});

/** Mỗi test bắt đầu từ database rỗng. audit_logs có trigger chặn TRUNCATE nên tạm tắt trigger. */
export async function resetDatabase(): Promise<void> {
    const { pool } = await import("@/lib/db");
    const client = await pool.connect();
    try {
        const { rows } = await client.query<{ tablename: string }>(
            "select tablename from pg_tables where schemaname = 'public'",
        );
        const tables = rows.map((r) => `"${r.tablename}"`).join(", ");
        await client.query("alter table audit_logs disable trigger user");
        await client.query(`truncate ${tables} restart identity cascade`);
        await client.query("alter table audit_logs enable trigger user");
    } finally {
        client.release();
    }
    const { redis } = await import("@/lib/redis");
    await redis.flushdb().catch(() => undefined);
}

beforeEach(async () => {
    await resetDatabase();
});

afterAll(async () => {
    const { pool } = await import("@/lib/db");
    await pool.end().catch(() => undefined);
});
