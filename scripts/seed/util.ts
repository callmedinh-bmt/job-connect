import { createHash } from "node:crypto";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Tx } from "@/lib/db";

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

/** Bộ sinh số giả ngẫu nhiên có seed (mulberry32): cùng seed thì luôn ra cùng dữ liệu. */
export class Rand {
    private state: number;
    constructor(seed: number) {
        this.state = seed >>> 0;
    }
    next(): number {
        this.state = (this.state + 0x6d2b79f5) >>> 0;
        let t = this.state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    /** Số nguyên trong [min, max]. */
    int(min: number, max: number): number {
        return min + Math.floor(this.next() * (max - min + 1));
    }
    chance(p: number): boolean {
        return this.next() < p;
    }
    pick<T>(items: readonly T[]): T {
        return items[this.int(0, items.length - 1)]!;
    }
    shuffle<T>(items: readonly T[]): T[] {
        const out = [...items];
        for (let i = out.length - 1; i > 0; i--) {
            const j = this.int(0, i);
            [out[i], out[j]] = [out[j]!, out[i]!];
        }
        return out;
    }
    sample<T>(items: readonly T[], n: number): T[] {
        return this.shuffle(items).slice(0, n);
    }
}

/**
 * UUIDv7 tất định: 48 bit đầu là mili giây của `at`, phần còn lại băm từ `key`.
 * Nhờ vậy chạy seed lại ra đúng các khóa cũ (onConflictDoNothing) mà vẫn sắp xếp theo thời gian.
 */
export function detId(key: string, at: Date): string {
    const h = createHash("sha1").update(key).digest("hex");
    const ts = at.getTime().toString(16).padStart(12, "0").slice(-12);
    const variant = "89ab"[parseInt(h[3]!, 16) % 4]!;
    return `${ts.slice(0, 8)}-${ts.slice(8, 12)}-7${h.slice(0, 3)}-${variant}${h.slice(4, 7)}-${h.slice(7, 19)}`;
}

export function slugify(text: string): string {
    return text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "D")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

export const ascii = (text: string): string => slugify(text).replace(/-/g, "");

export const pad = (n: number, width = 2): string => String(n).padStart(width, "0");

/** Nội suy tuyến tính giữa hai mốc thời gian (mili giây) theo u trong [0,1]. */
export const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;

const BATCH = 400;

/** Chèn theo lô; bản ghi đã tồn tại (cùng khóa) thì bỏ qua để chạy lại không lỗi. */
export async function insertAll<T extends PgTable>(tx: Tx, table: T, rows: T["$inferInsert"][]): Promise<number> {
    for (let i = 0; i < rows.length; i += BATCH) {
        await tx.insert(table).values(rows.slice(i, i + BATCH)).onConflictDoNothing();
    }
    return rows.length;
}
