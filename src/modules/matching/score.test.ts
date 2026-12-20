import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
    FIT_WEIGHTS,
    calibrateCosine,
    combineFit,
    conditionsScore,
    evidenceRate,
    fitLabel,
    potentialScore,
    skillMatch,
    suggestActions,
    type ConditionsInput,
    type FitComponent,
    type FitParts,
    type RequiredSkill,
    type StudentSkill,
} from "./score";

const COMPONENTS = Object.keys(FIT_WEIGHTS) as FitComponent[];
const req = (skillId: string, level: number): RequiredSkill => ({ skillId, name: `Kỹ năng ${skillId}`, level });
const have = (skillId: string, level: number, proven = false): StudentSkill => ({ skillId, level, proven });

/** Gọi hàm, trả lỗi ném ra (undefined nếu không ném). */
function catchError(fn: () => unknown): unknown {
    try {
        fn();
    } catch (e) {
        return e;
    }
    return undefined;
}

/** Yêu cầu có lỗi thật (không phải khung "not implemented"). */
function expectRealThrow(fn: () => unknown): void {
    const err = catchError(fn);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).not.toBe("not implemented");
}

const isInt0to100 = (n: number) => Number.isInteger(n) && n >= 0 && n <= 100;

const scoreArb = fc.integer({ min: 0, max: 100 });
const nullableScoreArb = fc.option(scoreArb, { nil: null });
const partsArb: fc.Arbitrary<FitParts> = fc.record({
    required: nullableScoreArb, content: nullableScoreArb, preferred: nullableScoreArb, conditions: nullableScoreArb,
});
const levelArb = fc.integer({ min: 1, max: 5 });

// Danh sách kỹ năng yêu cầu (id duy nhất) và kỹ năng sinh viên có thể bỏ sót / có mức bất kỳ.
const skillScenarioArb = fc
    .uniqueArray(fc.integer({ min: 1, max: 8 }), { minLength: 1, maxLength: 6 })
    .chain((ids) =>
        fc.record({
            required: fc.tuple(...ids.map((id) => levelArb.map((l) => req(`s${id}`, l)))),
            have: fc.tuple(...ids.map((id) => fc.option(fc.record({ level: levelArb, proven: fc.boolean() }), { nil: null }).map((h) => (h ? have(`s${id}`, h.level, h.proven) : null)))),
        }),
    )
    .map(({ required, have: h }) => ({ required: required as RequiredSkill[], have: h as (StudentSkill | null)[] }));

describe("skillMatch", () => {
    it("có bằng chứng, đủ mức → 100 và nằm trong matched", () => {
        const r = skillMatch([req("a", 3)], [have("a", 3, true)]);
        expect(r.score).toBe(100);
        expect(r.matched).toHaveLength(1);
        expect(r.missing).toHaveLength(0);
    });

    it("tự khai đúng mức yêu cầu: hệ số 0,8 → 80 và thuộc missing", () => {
        const r = skillMatch([req("a", 3)], [have("a", 3, false)]);
        expect(r.score).toBe(80);
        expect(r.matched).toHaveLength(0);
        expect(r.missing).toHaveLength(1);
    });

    it("tự khai mức cao hơn đủ bù hệ số → 100 và matched", () => {
        const r = skillMatch([req("a", 4)], [have("a", 5, false)]);
        expect(r.score).toBe(100);
        expect(r.matched).toHaveLength(1);
    });

    it("mức hiện có thấp hơn yêu cầu → điểm theo tỷ lệ", () => {
        expect(skillMatch([req("a", 4)], [have("a", 2, true)]).score).toBe(50);
    });

    it("không có kỹ năng → 0 và missing", () => {
        const r = skillMatch([req("a", 3)], []);
        expect(r.score).toBe(0);
        expect(r.missing).toHaveLength(1);
    });

    it("trung bình nhiều kỹ năng: một đạt một thiếu → 50", () => {
        const r = skillMatch([req("a", 3), req("b", 3)], [have("a", 3, true)]);
        expect(r.score).toBe(50);
        expect(r.matched).toHaveLength(1);
        expect(r.missing).toHaveLength(1);
    });

    it("kỹ năng thừa của sinh viên không ảnh hưởng điểm", () => {
        expect(skillMatch([req("a", 3)], [have("a", 3, true), have("zzz", 5, true)]).score).toBe(100);
    });

    it("không yêu cầu kỹ năng nào → score null", () => {
        const r = skillMatch([], [have("a", 3, true)]);
        expect(r.score).toBeNull();
        expect(r.matched).toEqual([]);
        expect(r.missing).toEqual([]);
    });

    it("property: matched + missing = số kỹ năng yêu cầu, điểm trong [0,100]", async () => {
        await fc.assert(
            fc.property(skillScenarioArb, ({ required, have: h }) => {
                const r = skillMatch(required, h.filter((x): x is StudentSkill => x !== null));
                expect(r.matched.length + r.missing.length).toBe(required.length);
                expect(r.score).not.toBeNull();
                expect(r.score!).toBeGreaterThanOrEqual(0);
                expect(r.score!).toBeLessThanOrEqual(100);
            }),
        );
    });

    it("property: thêm kỹ năng bắt buộc còn thiếu không làm giảm điểm", async () => {
        await fc.assert(
            fc.property(skillScenarioArb, fc.boolean(), levelArb, ({ required, have: h }, proven, level) => {
                const owned = h.filter((x): x is StudentSkill => x !== null);
                const missingIdx = h.findIndex((x) => x === null);
                fc.pre(missingIdx >= 0);
                const before = skillMatch(required, owned).score!;
                const after = skillMatch(required, [...owned, have(required[missingIdx].skillId, level, proven)]).score!;
                expect(after).toBeGreaterThanOrEqual(before);
            }),
        );
    });

    it("property: nâng mức hoặc thêm bằng chứng không làm giảm điểm", async () => {
        await fc.assert(
            fc.property(skillScenarioArb, fc.nat(), ({ required, have: h }, pick) => {
                const owned = h.filter((x): x is StudentSkill => x !== null);
                fc.pre(owned.length > 0);
                const i = pick % owned.length;
                const before = skillMatch(required, owned).score!;
                const leveled = owned.map((s, k) => (k === i ? { ...s, level: s.level + 1 } : s));
                const proven = owned.map((s, k) => (k === i ? { ...s, proven: true } : s));
                expect(skillMatch(required, leveled).score!).toBeGreaterThanOrEqual(before);
                expect(skillMatch(required, proven).score!).toBeGreaterThanOrEqual(before);
            }),
        );
    });
});

describe("calibrateCosine", () => {
    it("nội suy tuyến tính giữa hai ngưỡng", () => {
        expect(calibrateCosine(0.5, 0.2, 0.8)).toBeCloseTo(50, 5);
        expect(calibrateCosine(0.35, 0.2, 0.8)).toBeCloseTo(25, 5);
    });

    it("kẹp tại 0 khi thấp hơn hoặc bằng ngưỡng thấp, tại 100 khi cao hơn hoặc bằng ngưỡng cao", () => {
        expect(calibrateCosine(0.1, 0.2, 0.8)).toBe(0);
        expect(calibrateCosine(0.2, 0.2, 0.8)).toBe(0);
        expect(calibrateCosine(0.8, 0.2, 0.8)).toBe(100);
        expect(calibrateCosine(0.95, 0.2, 0.8)).toBe(100);
        expect(calibrateCosine(-1, 0.2, 0.8)).toBe(0);
        expect(calibrateCosine(1, 0.2, 0.8)).toBe(100);
    });

    it("ném lỗi khi low >= high", () => {
        expectRealThrow(() => calibrateCosine(0.5, 0.8, 0.2));
        expectRealThrow(() => calibrateCosine(0.5, 0.5, 0.5));
    });

    it("property: kết quả trong [0,100] và đơn điệu tăng theo cosine", async () => {
        await fc.assert(
            fc.property(
                fc.double({ min: -1, max: 1, noNaN: true }),
                fc.double({ min: -1, max: 1, noNaN: true }),
                fc.double({ min: -1, max: 0.9, noNaN: true }),
                fc.double({ min: 0.05, max: 1, noNaN: true }),
                (c1, c2, low, gap) => {
                    const high = low + gap;
                    const [a, b] = c1 <= c2 ? [c1, c2] : [c2, c1];
                    const ra = calibrateCosine(a, low, high);
                    const rb = calibrateCosine(b, low, high);
                    expect(ra).toBeGreaterThanOrEqual(0);
                    expect(rb).toBeLessThanOrEqual(100);
                    expect(rb).toBeGreaterThanOrEqual(ra);
                },
            ),
        );
    });
});

describe("conditionsScore", () => {
    const base: ConditionsInput = {
        challenge: { majorIds: [], years: [], hoursPerWeek: null, workMode: "REMOTE", location: "" },
        student: { majorId: null, year: null, hoursPerWeek: null, location: null, openToRemote: false },
    };
    const mk = (c: Partial<ConditionsInput["challenge"]>, s: Partial<ConditionsInput["student"]> = {}): ConditionsInput => ({
        challenge: { ...base.challenge, ...c },
        student: { ...base.student, ...s },
    });

    it("không khai báo điều kiện nào → null", () => {
        expect(conditionsScore(base)).toBeNull();
    });

    it("ngành: khớp 100, lệch 0, sinh viên thiếu dữ liệu 0", () => {
        expect(conditionsScore(mk({ majorIds: ["m1", "m2"] }, { majorId: "m2" }))).toBe(100);
        expect(conditionsScore(mk({ majorIds: ["m1"] }, { majorId: "m9" }))).toBe(0);
        expect(conditionsScore(mk({ majorIds: ["m1"] }, { majorId: null }))).toBe(0);
    });

    it("năm học: khớp 100, lệch 0, thiếu dữ liệu 0", () => {
        expect(conditionsScore(mk({ years: [3, 4] }, { year: 4 }))).toBe(100);
        expect(conditionsScore(mk({ years: [3, 4] }, { year: 1 }))).toBe(0);
        expect(conditionsScore(mk({ years: [3, 4] }, { year: null }))).toBe(0);
    });

    it("thời gian rảnh: min(rảnh/yêu cầu, 1) × 100", () => {
        expect(conditionsScore(mk({ hoursPerWeek: 20 }, { hoursPerWeek: 10 }))).toBe(50);
        expect(conditionsScore(mk({ hoursPerWeek: 20 }, { hoursPerWeek: 40 }))).toBe(100);
        expect(conditionsScore(mk({ hoursPerWeek: 20 }, { hoursPerWeek: 0 }))).toBe(0);
        expect(conditionsScore(mk({ hoursPerWeek: 20 }, { hoursPerWeek: null }))).toBe(0);
    });

    it("địa điểm ONSITE: cùng nơi không phân biệt hoa thường mới đạt", () => {
        const c = { workMode: "ONSITE" as const, location: "Hà Nội" };
        expect(conditionsScore(mk(c, { location: "hà nội" }))).toBe(100);
        expect(conditionsScore(mk(c, { location: "Đà Nẵng" }))).toBe(0);
        expect(conditionsScore(mk(c, { location: null }))).toBe(0);
        expect(conditionsScore(mk(c, { location: "Đà Nẵng", openToRemote: true }))).toBe(0);
    });

    it("địa điểm HYBRID: cùng nơi hoặc openToRemote thì đạt", () => {
        const c = { workMode: "HYBRID" as const, location: "Hà Nội" };
        expect(conditionsScore(mk(c, { location: "HÀ NỘI" }))).toBe(100);
        expect(conditionsScore(mk(c, { location: "Đà Nẵng", openToRemote: true }))).toBe(100);
        expect(conditionsScore(mk(c, { location: "Đà Nẵng", openToRemote: false }))).toBe(0);
    });

    it("địa điểm REMOTE: luôn đạt", () => {
        expect(conditionsScore(mk({ workMode: "REMOTE", location: "Hà Nội" }, { location: "Cần Thơ" }))).toBe(100);
        expect(conditionsScore(mk({ workMode: "REMOTE", location: "Hà Nội" }, { location: null }))).toBe(100);
    });

    it("nhiều điều kiện: lấy trung bình", () => {
        // ngành đạt (100), năm lệch (0) → 50
        expect(conditionsScore(mk({ majorIds: ["m1"], years: [4] }, { majorId: "m1", year: 2 }))).toBe(50);
        // ngành đạt, năm đạt, giờ 50% → (100 + 100 + 50) / 3
        const r = conditionsScore(mk({ majorIds: ["m1"], years: [4], hoursPerWeek: 20 }, { majorId: "m1", year: 4, hoursPerWeek: 10 }));
        expect(r).toBeCloseTo(250 / 3, 5);
    });

    it("property: nếu có khai báo ngành thì kết quả khác null và trong [0,100]", async () => {
        await fc.assert(
            fc.property(
                fc.array(fc.constantFrom("m1", "m2", "m3"), { minLength: 1, maxLength: 3 }),
                fc.option(fc.constantFrom("m1", "m2", "m3", "m4"), { nil: null }),
                fc.option(fc.integer({ min: 0, max: 60 }), { nil: null }),
                fc.integer({ min: 1, max: 60 }),
                (majorIds, majorId, studentHours, needHours) => {
                    const r = conditionsScore(mk({ majorIds, hoursPerWeek: needHours }, { majorId, hoursPerWeek: studentHours }));
                    expect(r).not.toBeNull();
                    expect(r!).toBeGreaterThanOrEqual(0);
                    expect(r!).toBeLessThanOrEqual(100);
                },
            ),
        );
    });

    it("property: thêm giờ rảnh không làm giảm điểm", async () => {
        await fc.assert(
            fc.property(fc.integer({ min: 1, max: 60 }), fc.integer({ min: 0, max: 60 }), fc.integer({ min: 0, max: 30 }), (need, h, extra) => {
                const lo = conditionsScore(mk({ hoursPerWeek: need }, { hoursPerWeek: h }))!;
                const hi = conditionsScore(mk({ hoursPerWeek: need }, { hoursPerWeek: h + extra }))!;
                expect(hi).toBeGreaterThanOrEqual(lo);
            }),
        );
    });
});

describe("combineFit", () => {
    it("ví dụ đặc tả: required 80, content 70, preferred 50, conditions 100 → 76", () => {
        const r = combineFit({ required: 80, content: 70, preferred: 50, conditions: 100 });
        expect(r.score).toBe(76);
        expect([...r.used].sort()).toEqual([...COMPONENTS].sort());
        expect(r.effectiveWeights).toEqual({ required: 45, content: 25, preferred: 15, conditions: 15 });
    });

    it("bỏ thành phần null và chia lại trọng số", () => {
        // (0,45×80 + 0,25×70 + 0,15×100) / 0,85 = 80,588 → 81
        const r = combineFit({ required: 80, content: 70, preferred: null, conditions: 100 });
        expect(r.score).toBe(81);
        expect([...r.used].sort()).toEqual(["conditions", "content", "required"]);
        expect(r.effectiveWeights.preferred).toBeUndefined();
    });

    it("chỉ một thành phần → điểm bằng chính thành phần đó, trọng số hiệu dụng 100", () => {
        const r = combineFit({ required: null, content: 64, preferred: null, conditions: null });
        expect(r.score).toBe(64);
        expect(r.used).toEqual(["content"]);
        expect(r.effectiveWeights).toEqual({ content: 100 });
    });

    it("tất cả null → 0, used và effectiveWeights rỗng", () => {
        const r = combineFit({ required: null, content: null, preferred: null, conditions: null });
        expect(r.score).toBe(0);
        expect(r.used).toEqual([]);
        expect(Object.keys(r.effectiveWeights)).toHaveLength(0);
    });

    it("thành phần bằng 0 vẫn được tính (khác null)", () => {
        const r = combineFit({ required: 0, content: 100, preferred: null, conditions: null });
        expect(r.used).toContain("required");
        // (0 + 25×100) / 70 = 35,71 → 36
        expect(r.score).toBe(36);
    });

    it("làm tròn half-up tại biên .5", () => {
        // (45×1 + 25×8) / 70 = 3,5 → 4
        expect(combineFit({ required: 1, content: 8, preferred: null, conditions: null }).score).toBe(4);
    });

    it("biên: toàn 0 → 0, toàn 100 → 100", () => {
        expect(combineFit({ required: 0, content: 0, preferred: 0, conditions: 0 }).score).toBe(0);
        expect(combineFit({ required: 100, content: 100, preferred: 100, conditions: 100 }).score).toBe(100);
    });

    it("property: kết quả là số nguyên 0..100", async () => {
        await fc.assert(fc.property(partsArb, (parts) => {
            expect(isInt0to100(combineFit(parts).score)).toBe(true);
        }));
    });

    it("property: effectiveWeights cộng đúng 100 khi có ít nhất một thành phần", async () => {
        await fc.assert(
            fc.property(partsArb, (parts) => {
                const r = combineFit(parts);
                const used = COMPONENTS.filter((k) => parts[k] !== null);
                const sum = Object.values(r.effectiveWeights).reduce((a, b) => a + b, 0);
                if (used.length === 0) {
                    expect(sum).toBe(0);
                } else {
                    expect(sum).toBe(100);
                    expect([...r.used].sort()).toEqual([...used].sort());
                }
            }),
        );
    });

    it("property: đơn điệu theo từng thành phần", async () => {
        await fc.assert(
            fc.property(partsArb, fc.constantFrom(...COMPONENTS), fc.integer({ min: 0, max: 100 }), (parts, key, bump) => {
                fc.pre(parts[key] !== null);
                const raised = { ...parts, [key]: Math.min(100, parts[key]! + bump) };
                expect(combineFit(raised).score).toBeGreaterThanOrEqual(combineFit(parts).score);
            }),
        );
    });

    it("property: điểm nằm giữa min và max của các thành phần đang dùng", async () => {
        await fc.assert(
            fc.property(partsArb, (parts) => {
                const vals = COMPONENTS.map((k) => parts[k]).filter((v): v is number => v !== null);
                fc.pre(vals.length > 0);
                const s = combineFit(parts).score;
                expect(s).toBeGreaterThanOrEqual(Math.min(...vals) - 1);
                expect(s).toBeLessThanOrEqual(Math.max(...vals) + 1);
            }),
        );
    });

    it("property: tăng kỹ năng bắt buộc đạt được không làm giảm combineFit", async () => {
        await fc.assert(
            fc.property(skillScenarioArb, partsArb, ({ required, have: h }, parts) => {
                const owned = h.filter((x): x is StudentSkill => x !== null);
                const missingIdx = h.findIndex((x) => x === null);
                fc.pre(missingIdx >= 0);
                const before = skillMatch(required, owned).score!;
                const after = skillMatch(required, [...owned, have(required[missingIdx].skillId, 5, true)]).score!;
                expect(combineFit({ ...parts, required: after }).score).toBeGreaterThanOrEqual(combineFit({ ...parts, required: before }).score);
            }),
        );
    });
});

describe("fitLabel", () => {
    it.each([
        [100, "Rất phù hợp"], [80, "Rất phù hợp"], [79, "Phù hợp"], [60, "Phù hợp"],
        [59, "Cần bổ sung"], [40, "Cần bổ sung"], [39, "Ít phù hợp"], [0, "Ít phù hợp"],
    ])("điểm %i → %s", (score, label) => {
        expect(fitLabel(score)).toBe(label);
    });

    it("property: nhãn khớp khoảng điểm với mọi số nguyên 0..100", async () => {
        await fc.assert(
            fc.property(fc.integer({ min: 0, max: 100 }), (s) => {
                const expected = s >= 80 ? "Rất phù hợp" : s >= 60 ? "Phù hợp" : s >= 40 ? "Cần bổ sung" : "Ít phù hợp";
                expect(fitLabel(s)).toBe(expected);
            }),
        );
    });
});

describe("evidenceRate", () => {
    it("tỷ lệ kỹ năng yêu cầu có bằng chứng", () => {
        expect(evidenceRate(["a", "b"], ["a"])).toBe(50);
        expect(evidenceRate(["a", "b"], ["a", "b"])).toBe(100);
        expect(evidenceRate(["a", "b"], [])).toBe(0);
    });

    it("bằng chứng cho kỹ năng không yêu cầu bị bỏ qua", () => {
        expect(evidenceRate(["a"], ["x", "y"])).toBe(0);
        expect(evidenceRate(["a", "b"], ["a", "x"])).toBe(50);
    });

    it("không có kỹ năng yêu cầu → null", () => {
        expect(evidenceRate([], ["a"])).toBeNull();
        expect(evidenceRate([], [])).toBeNull();
    });

    it("property: kết quả trong [0,100] khi có kỹ năng yêu cầu", async () => {
        const ids = fc.uniqueArray(fc.constantFrom("a", "b", "c", "d", "e", "f"), { maxLength: 6 });
        await fc.assert(
            fc.property(ids.filter((x) => x.length > 0), ids, (required, proven) => {
                const r = evidenceRate(required, proven);
                expect(r).not.toBeNull();
                expect(r!).toBeGreaterThanOrEqual(0);
                expect(r!).toBeLessThanOrEqual(100);
            }),
        );
    });
});

describe("potentialScore", () => {
    it("đủ ba thành phần: 60% fit + 25% kết quả trước + 15% bằng chứng", () => {
        const r = potentialScore({ fit: 80, previousAvg100: 60, evidence: 40 });
        expect(r.score).toBe(69);
        expect([...r.used].sort()).toEqual(["evidence", "fit", "previous"]);
        expect(r.unused).toEqual([]);
    });

    it("thiếu kết quả trước: bỏ và chia lại, không trừ điểm", () => {
        // (60×80 + 15×40) / 75 = 72
        const r = potentialScore({ fit: 80, previousAvg100: null, evidence: 40 });
        expect(r.score).toBe(72);
        expect([...r.used].sort()).toEqual(["evidence", "fit"]);
        expect(r.unused).toEqual(["previous"]);
    });

    it("thiếu bằng chứng", () => {
        // (60×80 + 25×60) / 85 = 74,12 → 74
        const r = potentialScore({ fit: 80, previousAvg100: 60, evidence: null });
        expect(r.score).toBe(74);
        expect(r.unused).toEqual(["evidence"]);
    });

    it("chỉ có fit → điểm bằng fit, hai thành phần còn lại unused", () => {
        const r = potentialScore({ fit: 77, previousAvg100: null, evidence: null });
        expect(r.score).toBe(77);
        expect(r.used).toEqual(["fit"]);
        expect([...r.unused].sort()).toEqual(["evidence", "previous"]);
    });

    it("làm tròn half-up tại biên .5", () => {
        // (60×1 + 25×2 + 15×16) / 100 = 3,5 → 4
        expect(potentialScore({ fit: 1, previousAvg100: 2, evidence: 16 }).score).toBe(4);
    });

    it("thành phần bằng 0 vẫn được dùng (không coi như thiếu)", () => {
        const r = potentialScore({ fit: 100, previousAvg100: 0, evidence: 0 });
        expect(r.used).toHaveLength(3);
        expect(r.score).toBe(60);
    });

    it("property: số nguyên 0..100, used và unused không giao nhau", async () => {
        await fc.assert(
            fc.property(scoreArb, nullableScoreArb, nullableScoreArb, (fit, previousAvg100, evidence) => {
                const r = potentialScore({ fit, previousAvg100, evidence });
                expect(isInt0to100(r.score)).toBe(true);
                expect(r.used).toContain("fit");
                for (const u of r.unused) expect(r.used).not.toContain(u);
                expect(r.used.length + r.unused.length).toBe(3);
            }),
        );
    });

    it("property: đơn điệu theo fit", async () => {
        await fc.assert(
            fc.property(scoreArb, scoreArb, nullableScoreArb, nullableScoreArb, (a, b, prev, ev) => {
                const [lo, hi] = a <= b ? [a, b] : [b, a];
                expect(potentialScore({ fit: hi, previousAvg100: prev, evidence: ev }).score).toBeGreaterThanOrEqual(
                    potentialScore({ fit: lo, previousAvg100: prev, evidence: ev }).score,
                );
            }),
        );
    });
});

describe("suggestActions", () => {
    it("không thiếu gì → rỗng", () => {
        expect(suggestActions([], [])).toEqual([]);
    });

    it("tối đa 3 việc dù thiếu nhiều kỹ năng, theo thứ tự đầu vào", () => {
        const r = suggestActions(["React", "SQL", "Docker", "Go", "Rust"], ["Ảnh đại diện"]);
        expect(r).toHaveLength(3);
        expect(r[0]).toContain("React");
        expect(r[1]).toContain("SQL");
        expect(r[2]).toContain("Docker");
    });

    it("ưu tiên kỹ năng thiếu, rồi mới tới dữ liệu hồ sơ thiếu", () => {
        const r = suggestActions(["React"], ["Giới thiệu bản thân", "Dự án"]);
        expect(r).toHaveLength(3);
        expect(r[0]).toContain("React");
        expect(r[1]).toContain("Giới thiệu bản thân");
        expect(r[2]).toContain("Dự án");
    });

    it("chỉ thiếu dữ liệu hồ sơ → gợi ý dữ liệu, không bịa thêm", () => {
        const r = suggestActions([], ["Dự án"]);
        expect(r).toHaveLength(1);
        expect(r[0]).toContain("Dự án");
    });

    it("property: số việc = min(3, tổng số thiếu), không rỗng khi có thiếu", async () => {
        const names = fc.array(fc.string({ minLength: 1, maxLength: 12 }).filter((s) => s.trim().length > 0), { maxLength: 8 });
        await fc.assert(
            fc.property(names, names, (skills, data) => {
                const r = suggestActions(skills, data);
                expect(r.length).toBe(Math.min(3, skills.length + data.length));
                expect(r.length).toBeLessThanOrEqual(3);
            }),
        );
    });
});
