import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

type G = typeof globalThis & { __pgPool?: Pool };
const g = globalThis as G;

function createPool(): Pool {
    const pool = new Pool({
        connectionString: process.env.DATABASE_URL,
        max: Number(process.env.PG_POOL_MAX ?? 20),
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
        statement_timeout: 30_000,
    });
    pool.on("error", (err) => {
        // Lỗi ở kết nối rảnh không được làm sập tiến trình.
        console.error(JSON.stringify({ level: "ERROR", module: "db", message: "pg pool error", error: err.message }));
    });
    return pool;
}

export const pool: Pool = g.__pgPool ?? (g.__pgPool = createPool());
export const db: NodePgDatabase<typeof schema> = drizzle(pool, { schema });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;
export { schema };
