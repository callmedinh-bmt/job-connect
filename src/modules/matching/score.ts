import { AppError } from "@/modules/common/errors";

/**
 * Công thức điểm phù hợp và điểm tiềm năng (mục 5A). Hàm thuần, không đụng DB hay model.
 * Mọi điểm 0..100, kết quả cuối là số nguyên.
 */
export const FIT_WEIGHTS = { required: 45, content: 25, preferred: 15, conditions: 15 } as const;
export type FitComponent = keyof typeof FIT_WEIGHTS;
export type FitParts = Record<FitComponent, number | null>;

export const POTENTIAL_WEIGHTS = { fit: 60, previous: 25, evidence: 15 } as const;

export interface RequiredSkill { skillId: string; name: string; level: number }
export interface StudentSkill { skillId: string; level: number; proven: boolean }

export interface SkillMatch {
    /** null khi bài toán không khai báo kỹ năng loại này */
    score: number | null;
    matched: string[];
    missing: string[];
}

/**
 * Mỗi kỹ năng yêu cầu: min(mức_hiện_có × hệ_số / mức_yêu_cầu, 1), hệ số 1,0 nếu có bằng chứng (proven), 0,8 nếu tự khai;
 * không có kỹ năng = 0. Điểm = trung bình × 100. "matched" là kỹ năng đạt ≥ mức yêu cầu sau hệ số, còn lại vào "missing".
 */
export function skillMatch(required: RequiredSkill[], have: StudentSkill[]): SkillMatch {
    if (required.length === 0) {
        return { score: null, matched: [], missing: [] };
    }

    const haveMap = new Map<string, StudentSkill>();
    for (const s of have) {
        haveMap.set(s.skillId, s);
    }

    const matched: string[] = [];
    const missing: string[] = [];
    let ratioSum = 0;

    for (const req of required) {
        const studentSkill = haveMap.get(req.skillId);
        if (!studentSkill) {
            missing.push(req.skillId);
            continue;
        }
        // Nhân 10 để so sánh số nguyên tránh sai số float khi nhân 0.8
        const factor10 = studentSkill.proven ? 10 : 8;
        const effective10 = studentSkill.level * factor10;
        const req10 = req.level * 10;

        ratioSum += Math.min(effective10 / req10, 1);
        if (effective10 >= req10) {
            matched.push(req.skillId);
        } else {
            missing.push(req.skillId);
        }
    }

    return {
        score: (ratioSum / required.length) * 100,
        matched,
        missing,
    };
}

/** Quy đổi cosine về 0..100 theo hai ngưỡng thấp/cao đo từ dữ liệu; kẹp trong [0,100]. low >= high thì ném lỗi. */
export function calibrateCosine(cosine: number, low: number, high: number): number {
    if (low >= high) {
        throw new AppError("VALIDATION", "Ngưỡng low phải nhỏ hơn high");
    }
    if (cosine <= low) return 0;
    if (cosine >= high) return 100;
    return ((cosine - low) / (high - low)) * 100;
}

export interface ConditionsInput {
    challenge: { majorIds: string[]; years: number[]; hoursPerWeek: number | null; workMode: "ONSITE" | "REMOTE" | "HYBRID"; location: string };
    student: { majorId: string | null; year: number | null; hoursPerWeek: number | null; location: string | null; openToRemote: boolean };
}
/**
 * Trung bình các điều kiện được bài toán khai báo (ngành, năm học, thời gian rảnh, địa điểm/từ xa), mỗi cái 0 hoặc 100
 * (thời gian rảnh: min(rảnh/yêu cầu,1)×100). Không khai báo điều kiện nào thì trả null. Sinh viên thiếu dữ liệu cho điều kiện đã khai báo thì tính 0.
 * Địa điểm: workMode REMOTE luôn đạt; ONSITE/HYBRID đạt khi cùng địa điểm (so sánh không phân biệt hoa thường) hoặc (HYBRID và openToRemote).
 */
export function conditionsScore(input: ConditionsInput): number | null {
    const { challenge, student } = input;
    const scores: number[] = [];

    if (challenge.majorIds.length > 0) {
        scores.push(student.majorId !== null && challenge.majorIds.includes(student.majorId) ? 100 : 0);
    }
    if (challenge.years.length > 0) {
        scores.push(student.year !== null && challenge.years.includes(student.year) ? 100 : 0);
    }
    if (challenge.hoursPerWeek !== null) {
        const ratio = student.hoursPerWeek !== null ? Math.min(student.hoursPerWeek / challenge.hoursPerWeek, 1) : 0;
        scores.push(ratio * 100);
    }

    // workMode REMOTE mà location rỗng thì không coi là điều kiện địa điểm được khai báo
    const hasLocationCondition = challenge.workMode !== "REMOTE" || challenge.location.trim().length > 0;
    if (hasLocationCondition) {
        if (challenge.workMode === "REMOTE") {
            scores.push(100);
        } else {
            const sameLocation =
                student.location !== null &&
                student.location.trim().toLowerCase() === challenge.location.trim().toLowerCase();
            const ok = sameLocation || (challenge.workMode === "HYBRID" && student.openToRemote);
            scores.push(ok ? 100 : 0);
        }
    }

    if (scores.length === 0) return null;
    return scores.reduce((a, b) => a + b, 0) / scores.length;
}

export interface Combined {
    score: number;
    /** Các thành phần thực sự được dùng (khác null) */
    used: FitComponent[];
    /** Trọng số hiệu dụng sau khi chia lại, tổng = 100 (hoặc rỗng nếu không có thành phần) */
    effectiveWeights: Partial<Record<FitComponent, number>>;
}

/** Phân bổ tổng 100 trọng số nguyên bằng phương pháp phần dư lớn nhất để tránh sai số float khi cộng. */
function redistributeWeights(used: FitComponent[]): Partial<Record<FitComponent, number>> {
    const totalWeight = used.reduce((sum, k) => sum + FIT_WEIGHTS[k], 0);
    const items = used.map((k) => {
        const exact = (FIT_WEIGHTS[k] * 100) / totalWeight;
        const floorVal = Math.floor(exact);
        return { key: k, floorVal, remainder: (FIT_WEIGHTS[k] * 100) % totalWeight };
    });

    const remaining = 100 - items.reduce((sum, item) => sum + item.floorVal, 0);
    const byRemainder = [...items].sort((a, b) => b.remainder - a.remainder);
    for (let i = 0; i < remaining; i++) {
        byRemainder[i].floorVal += 1;
    }

    const result: Partial<Record<FitComponent, number>> = {};
    for (const item of items) {
        result[item.key] = item.floorVal;
    }
    return result;
}

/** Thành phần null bị bỏ và chia lại trọng số; tất cả null thì score = 0. Làm tròn half-up thành số nguyên. */
export function combineFit(parts: FitParts): Combined {
    const keys = Object.keys(FIT_WEIGHTS) as FitComponent[];
    const used = keys.filter((k) => parts[k] !== null);
    if (used.length === 0) {
        return { score: 0, used: [], effectiveWeights: {} };
    }

    const totalWeight = used.reduce((sum, k) => sum + FIT_WEIGHTS[k], 0);
    const weightedSum = used.reduce((sum, k) => sum + FIT_WEIGHTS[k] * parts[k]!, 0);
    const score = Math.floor((2 * weightedSum + totalWeight) / (2 * totalWeight));

    return {
        score,
        used,
        effectiveWeights: redistributeWeights(used),
    };
}

export type FitLabel = "Rất phù hợp" | "Phù hợp" | "Cần bổ sung" | "Ít phù hợp";
/** >=80 Rất phù hợp; 60-79 Phù hợp; 40-59 Cần bổ sung; <40 Ít phù hợp. */
export function fitLabel(score: number): FitLabel {
    if (score >= 80) return "Rất phù hợp";
    if (score >= 60) return "Phù hợp";
    if (score >= 40) return "Cần bổ sung";
    return "Ít phù hợp";
}

/** Tỷ lệ kỹ năng yêu cầu có bằng chứng (0..100). Không có kỹ năng yêu cầu thì null. */
export function evidenceRate(requiredSkillIds: string[], provenSkillIds: string[]): number | null {
    if (requiredSkillIds.length === 0) return null;
    const provenSet = new Set(provenSkillIds);
    const matchedCount = requiredSkillIds.filter((id) => provenSet.has(id)).length;
    return (matchedCount / requiredSkillIds.length) * 100;
}

export interface PotentialInput {
    fit: number;
    /** Trung bình điểm bài trước đã công bố, thang 0..100; null nếu chưa có hoặc sinh viên không đồng ý chia sẻ */
    previousAvg100: number | null;
    evidence: number | null;
}
export interface PotentialResult { score: number; used: ("fit" | "previous" | "evidence")[]; unused: ("previous" | "evidence")[] }
/** 60% fit + 25% kết quả trước + 15% bằng chứng; thành phần null bị bỏ và chia lại, không trừ điểm. Làm tròn half-up. */
export function potentialScore(input: PotentialInput): PotentialResult {
    const used: ("fit" | "previous" | "evidence")[] = ["fit"];
    const unused: ("previous" | "evidence")[] = [];

    let totalWeight: number = POTENTIAL_WEIGHTS.fit;
    let weightedSum = POTENTIAL_WEIGHTS.fit * input.fit;

    if (input.previousAvg100 !== null) {
        used.push("previous");
        totalWeight += POTENTIAL_WEIGHTS.previous;
        weightedSum += POTENTIAL_WEIGHTS.previous * input.previousAvg100;
    } else {
        unused.push("previous");
    }

    if (input.evidence !== null) {
        used.push("evidence");
        totalWeight += POTENTIAL_WEIGHTS.evidence;
        weightedSum += POTENTIAL_WEIGHTS.evidence * input.evidence;
    } else {
        unused.push("evidence");
    }

    const score = Math.floor((2 * weightedSum + totalWeight) / (2 * totalWeight));
    return { score, used, unused };
}

/** Tối đa 3 việc nên làm, ưu tiên: bổ sung kỹ năng thiếu (theo thứ tự), rồi dữ liệu hồ sơ còn thiếu. Không bịa thêm. */
export function suggestActions(missingSkills: string[], missingData: string[]): string[] {
    const actions = [
        ...missingSkills.map((skill) => `Bổ sung kỹ năng ${skill}`),
        ...missingData.map((data) => `Cập nhật ${data}`),
    ];
    return actions.slice(0, 3);
}
