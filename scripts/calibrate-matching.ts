/**
 * HIỆU CHỈNH NGƯỠNG COSINE CHO AI SO KHỚP (ghi vào docs/DECISIONS.md)
 *
 * 1. Lý do:
 *    Các mô hình họ E5 (`Xenova/multilingual-e5-small`, tiền tố `"query: "` cho cả hai đầu)
 *    thường cho độ tương đồng cosine tập trung ở dải cao (~0.75 - 0.94). Nếu nhân thẳng 100,
 *    mọi cặp hồ sơ - bài toán đều nằm quanh 75 - 94 và mất khả năng phân biệt.
 *
 * 2. Cách đo:
 *    - Lấy tập mẫu cặp (sinh viên, bài toán) từ DB: ưu tiên các cặp đã có đơn ứng tuyển (`applications`),
 *      và bổ sung các cặp chéo (`student_profiles x challenges` ở trạng thái OPEN/SCREENING/IN_PROGRESS/GRADING/CLOSED)
 *      để bao phủ cả cặp phù hợp lẫn cặp ngẫu nhiên không phù hợp.
 *    - Yêu cầu tối thiểu 20 cặp hợp lệ; nếu thiếu thì dừng và báo lỗi để tránh hiệu chỉnh trên mẫu quá nhỏ.
 *    - Đảm bảo vector 384 chiều đã được tạo trong `profile_embeddings` và `challenge_embeddings`
 *      (cắt đoạn <= 480 token, mean pooling, chuẩn hóa L2).
 *    - Tính độ tương đồng cosine bằng pgvector SQL: `1 - (profile_embeddings.embedding <=> challenge_embeddings.embedding)`.
 *    - Sắp xếp tăng dần các giá trị cosine và lấy:
 *      + `match.cosineLow`  = phân vị thứ 10 (p10, nội suy tuyến tính), làm tròn 4 chữ số thập phân.
 *      + `match.cosineHigh` = phân vị thứ 95 (p95, nội suy tuyến tính), làm tròn 4 chữ số thập phân.
 *    - Ghi hai ngưỡng mới vào `system_settings` (`match.cosineLow`, `match.cosineHigh`).
 */
import { sql } from "drizzle-orm";
import { db, pool, schema } from "../src/lib/db";
import { moduleLogger } from "../src/lib/logger";
import { redis } from "../src/lib/redis";
import { setSetting } from "../src/modules/common/settings";
import { ensureChallengeEmbedding, ensureProfileEmbedding } from "../src/modules/matching/service";

const log = moduleLogger("calibrate-matching");
const MIN_PAIRS = 20;
const MAX_SAMPLE_PAIRS = 200;

function percentile(sorted: number[], p: number): number {
    if (sorted.length === 0) throw new Error("Danh sách rỗng");
    if (sorted.length === 1) return sorted[0]!;
    const idx = (p / 100) * (sorted.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo]!;
    const weight = idx - lo;
    return sorted[lo]! * (1 - weight) + sorted[hi]! * weight;
}

function round4(n: number): number {
    return Math.round(n * 10_000) / 10_000;
}

async function collectSamplePairs(): Promise<{ studentId: string; challengeId: string }[]> {
    const appPairs = await db
        .select({ studentId: schema.applications.studentId, challengeId: schema.applications.challengeId })
        .from(schema.applications)
        .limit(MAX_SAMPLE_PAIRS);

    const seen = new Set(appPairs.map((p) => `${p.studentId}:${p.challengeId}`));
    const pairs = [...appPairs];

    if (pairs.length < MAX_SAMPLE_PAIRS) {
        const [students, challenges] = await Promise.all([
            db.select({ id: schema.studentProfiles.id }).from(schema.studentProfiles).limit(30),
            db.select({ id: schema.challenges.id }).from(schema.challenges).limit(30),
        ]);
        for (const s of students) {
            for (const c of challenges) {
                const key = `${s.id}:${c.id}`;
                if (seen.has(key)) continue;
                seen.add(key);
                pairs.push({ studentId: s.id, challengeId: c.id });
                if (pairs.length >= MAX_SAMPLE_PAIRS) break;
            }
            if (pairs.length >= MAX_SAMPLE_PAIRS) break;
        }
    }

    return pairs;
}

async function measurePairCosines(pairs: { studentId: string; challengeId: string }[]): Promise<number[]> {
    const studentIds = [...new Set(pairs.map((p) => p.studentId))];
    const challengeIds = [...new Set(pairs.map((p) => p.challengeId))];

    for (const sid of studentIds) await ensureProfileEmbedding(sid);
    for (const cid of challengeIds) await ensureChallengeEmbedding(cid);

    const cosines: number[] = [];
    for (const pair of pairs) {
        const [row] = await db
            .select({
                cosine: sql<number>`1 - (${schema.profileEmbeddings.embedding} <=> ${schema.challengeEmbeddings.embedding})`,
            })
            .from(schema.profileEmbeddings)
            .innerJoin(schema.challengeEmbeddings, sql`${schema.challengeEmbeddings.challengeId} = ${pair.challengeId}`)
            .where(sql`${schema.profileEmbeddings.studentId} = ${pair.studentId}`)
            .limit(1);
        if (row && Number.isFinite(Number(row.cosine))) {
            cosines.push(Number(row.cosine));
        }
    }
    return cosines;
}

async function main() {
    const pairs = await collectSamplePairs();
    if (pairs.length < MIN_PAIRS) {
        throw new Error(`Cần tối thiểu ${MIN_PAIRS} cặp (hồ sơ, bài toán) để hiệu chỉnh, hiện chỉ có ${pairs.length} cặp`);
    }

    const cosines = await measurePairCosines(pairs);
    if (cosines.length < MIN_PAIRS) {
        throw new Error(`Chỉ đo được ${cosines.length} giá trị cosine hợp lệ, cần tối thiểu ${MIN_PAIRS}`);
    }

    const sorted = [...cosines].sort((a, b) => a - b);
    const low = round4(percentile(sorted, 10));
    const high = round4(percentile(sorted, 95));
    if (low >= high) {
        throw new Error(`Ngưỡng đo được không hợp lệ: low (${low}) >= high (${high})`);
    }

    await setSetting(db, "match.cosineLow", low, null);
    await setSetting(db, "match.cosineHigh", high, null);

    const stats = {
        pairCount: sorted.length,
        min: round4(sorted[0]!),
        p10: low,
        p50: round4(percentile(sorted, 50)),
        p95: high,
        max: round4(sorted[sorted.length - 1]!),
        cosineLow: low,
        cosineHigh: high,
    };

    log.info(stats, "calibrated matching cosine thresholds");
    process.stdout.write(`${JSON.stringify(stats, null, 2)}\n`);
}

main()
    .catch((err) => {
        log.error({ err: err instanceof Error ? err.message : String(err) }, "calibration failed");
        process.exitCode = 1;
    })
    .finally(async () => {
        await pool.end().catch(() => undefined);
        redis.disconnect();
    });
