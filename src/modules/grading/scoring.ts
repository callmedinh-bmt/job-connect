import { AppError } from "@/modules/common/errors";

/**
 * Tính điểm, xếp hạng. Mọi phép tính dùng số nguyên để không sai số (không dùng float cho tổng điểm).
 * Điểm mỗi tiêu chí: 0..10, bước 0,5. Tổng = Σ(trọng_số_i × điểm_i) / 100, làm tròn half-up 2 chữ số.
 */
export interface CriterionDef {
    id: string;
    /** Số nguyên 1..100 */
    weight: number;
    /** Thứ tự hiển thị, nhỏ hơn = đứng trước */
    position: number;
}

export interface ScoreEntry {
    criterionId: string;
    graderId: string;
    score: number;
}

export interface Aggregate {
    /** Điểm trung bình theo từng tiêu chí (mọi người chấm), làm tròn 2 chữ số, theo thứ tự criteria đầu vào */
    perCriterion: { criterionId: string; avg: number }[];
    /** Tổng điểm 0..10, 2 chữ số thập phân, tính từ giá trị chính xác (không từ avg đã làm tròn) */
    total: number;
    gradersCount: number;
}

/** Làm tròn half-up phân số không âm (numerator / denominator) về số nguyên. */
function roundHalfUpInt(numerator: number, denominator: number): number {
    return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

export function isValidScore(n: number): boolean {
    // Nhân 2 để chuyển bước 0,5 thành số nguyên, tránh sai số biểu diễn float
    return Number.isFinite(n) && n >= 0 && n <= 10 && Number.isInteger(n * 2);
}

/** 3..8 tiêu chí, mỗi trọng số là số nguyên 1..100, tổng đúng 100. */
export function validateCriteriaWeights(weights: number[]): { ok: true } | { ok: false; error: string } {
    if (weights.length < 3 || weights.length > 8) {
        return { ok: false, error: "Số lượng tiêu chí phải từ 3 đến 8" };
    }
    let sum = 0;
    for (const w of weights) {
        if (!Number.isInteger(w) || w < 1 || w > 100) {
            return { ok: false, error: "Mỗi trọng số phải là số nguyên từ 1 đến 100" };
        }
        sum += w;
    }
    if (sum !== 100) {
        return { ok: false, error: "Tổng trọng số phải bằng 100" };
    }
    return { ok: true };
}

/** Ném AppError("VALIDATION") nếu điểm không hợp lệ, tiêu chí lạ, hoặc người chấm thiếu tiêu chí nào đó. */
export function aggregateScores(criteria: CriterionDef[], entries: ScoreEntry[]): Aggregate {
    if (entries.length === 0) {
        throw new AppError("VALIDATION", "Chưa có điểm nào được chấm");
    }

    const criterionIds = new Set(criteria.map((c) => c.id));
    // Lưu điểm nhân 2 (số nguyên 0..20) theo từng người chấm -> từng tiêu chí
    const byGrader = new Map<string, Map<string, number>>();

    for (const entry of entries) {
        if (!isValidScore(entry.score)) {
            throw new AppError("VALIDATION", `Điểm không hợp lệ: ${entry.score}`);
        }
        if (!criterionIds.has(entry.criterionId)) {
            throw new AppError("VALIDATION", `Tiêu chí không tồn tại: ${entry.criterionId}`);
        }
        let graderScores = byGrader.get(entry.graderId);
        if (!graderScores) {
            graderScores = new Map<string, number>();
            byGrader.set(entry.graderId, graderScores);
        }
        if (graderScores.has(entry.criterionId)) {
            throw new AppError("VALIDATION", `Người chấm ${entry.graderId} đã chấm trùng tiêu chí ${entry.criterionId}`);
        }
        graderScores.set(entry.criterionId, Math.round(entry.score * 2));
    }

    for (const [graderId, graderScores] of byGrader) {
        if (graderScores.size !== criteria.length) {
            throw new AppError("VALIDATION", `Người chấm ${graderId} chưa chấm đủ tiêu chí`);
        }
    }

    const gradersCount = byGrader.size;
    let weightedSum2 = 0;

    const perCriterion = criteria.map((c) => {
        let sum2 = 0;
        for (const graderScores of byGrader.values()) {
            sum2 += graderScores.get(c.id)!;
        }
        weightedSum2 += c.weight * sum2;
        // avg = sum2 / (2 * gradersCount); nhân 100 thành (sum2 * 50) / gradersCount để làm tròn half-up 2 chữ số
        const avgCents = roundHalfUpInt(sum2 * 50, gradersCount);
        return { criterionId: c.id, avg: avgCents / 100 };
    });

    // total chính xác = weightedSum2 / (200 * gradersCount); nhân 100 thành weightedSum2 / (2 * gradersCount)
    const totalCents = roundHalfUpInt(weightedSum2, 2 * gradersCount);
    return {
        perCriterion,
        total: totalCents / 100,
        gradersCount,
    };
}

/** Danh sách tiêu chí mà hai người chấm lệch nhau từ `threshold` điểm trở lên (mặc định 3). */
export function detectDisagreement(
    entries: ScoreEntry[],
    threshold = 3,
): { criterionId: string; graderA: string; graderB: string; diff: number }[] {
    const byCriterion = new Map<string, ScoreEntry[]>();
    for (const entry of entries) {
        const list = byCriterion.get(entry.criterionId);
        if (list) list.push(entry);
        else byCriterion.set(entry.criterionId, [entry]);
    }

    const result: { criterionId: string; graderA: string; graderB: string; diff: number }[] = [];
    for (const [criterionId, list] of byCriterion) {
        for (let i = 0; i < list.length; i++) {
            for (let j = i + 1; j < list.length; j++) {
                const diff = Math.abs(list[i].score - list[j].score);
                if (diff >= threshold) {
                    result.push({
                        criterionId,
                        graderA: list[i].graderId,
                        graderB: list[j].graderId,
                        diff,
                    });
                }
            }
        }
    }
    return result;
}

export interface RankInput {
    applicationId: string;
    total: number;
    /** criterionId -> điểm trung bình tiêu chí */
    perCriterion: Record<string, number>;
    submittedAt: Date;
}
export interface Ranked extends RankInput {
    rank: number;
}

/** So sánh hai bài nộp theo thứ tự xếp hạng: < 0 nghĩa là a đứng trước b, 0 nghĩa là đồng hạng. */
function compareRankItems(a: RankInput, b: RankInput, orderedCriteria: CriterionDef[]): number {
    if (a.total !== b.total) return b.total - a.total;
    for (const c of orderedCriteria) {
        const sa = a.perCriterion[c.id] ?? 0;
        const sb = b.perCriterion[c.id] ?? 0;
        if (sa !== sb) return sb - sa;
    }
    return a.submittedAt.getTime() - b.submittedAt.getTime();
}

/**
 * Sắp xếp: tổng giảm dần; bằng nhau thì so lần lượt điểm tiêu chí theo trọng số giảm dần
 * (trọng số bằng nhau thì theo position tăng dần); vẫn bằng thì nộp sớm hơn đứng trước.
 * rank = 1,2,3... theo thứ tự đã sắp; hai bản ghi giống hệt mọi tiêu chí và cùng thời điểm nộp thì cùng hạng.
 */
export function rankSubmissions(items: RankInput[], criteria: CriterionDef[]): Ranked[] {
    if (items.length === 0) return [];

    const orderedCriteria = [...criteria].sort((a, b) => b.weight - a.weight || a.position - b.position);
    const sorted = [...items].sort((a, b) => compareRankItems(a, b, orderedCriteria));

    let currentRank = 1;
    return sorted.map((item, idx) => {
        if (idx > 0 && compareRankItems(sorted[idx - 1], item, orderedCriteria) !== 0) {
            currentRank = idx + 1;
        }
        return { ...item, rank: currentRank };
    });
}
