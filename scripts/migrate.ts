import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

/** Chạy toàn bộ migration SQL trong thư mục drizzle/. An toàn khi chạy lại. */
async function main() {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("Thiếu biến môi trường DATABASE_URL");
    const pool = new Pool({ connectionString: url, max: 1 });
    const started = Date.now();
    try {
        await migrate(drizzle(pool), { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
        console.log(JSON.stringify({ level: "INFO", module: "migrate", message: "migration done", ms: Date.now() - started }));
    } finally {
        await pool.end();
    }
}

main().catch((e) => {
    console.error(JSON.stringify({ level: "ERROR", module: "migrate", message: String(e?.message ?? e), cause: String(e?.cause?.message ?? e?.cause ?? "") }));
    process.exit(1);
});
