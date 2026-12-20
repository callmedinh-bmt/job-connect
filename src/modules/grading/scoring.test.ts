import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { AppError } from "@/modules/common/errors";
import {
    aggregateScores,
    detectDisagreement,
    isValidScore,
    rankSubmissions,
    validateCriteriaWeights,
    type CriterionDef,
    type RankInput,
    type ScoreEntry,
} from "./scoring";

const crit = (weights: number[]): CriterionDef[] => weights.map((weight, i) => ({ id: `c${i + 1}`, weight, position: i + 1 }));

/** Tạo entries: scoresByGrader[g][i] là điểm của người chấm g cho tiêu chí i. */
const entriesOf = (criteria: CriterionDef[], scoresByGrader: number[][]): ScoreEntry[] =>
    scoresByGrader.flatMap((scores, g) => criteria.map((c, i) => ({ criterionId: c.id, graderId: `g${g + 1}`, score: scores[i] })));

function catchError(fn: () => unknown): unknown {
    try {
        fn();
    } catch (e) {
        return e;
    }
    return undefined;
}

function expectValidation(fn: () => unknown): void {
    const err = catchError(fn);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe("VALIDATION");
}

const hasAtMost2Decimals = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-7;

// Bộ sinh dữ liệu: 3..8 tiêu chí, trọng số nguyên >=1 tổng 100, điểm bước 0,5 trong 0..10.
const weightsArb = fc
    .integer({ min: 3, max: 8 })
    .chain((n) =>
        fc.uniqueArray(fc.integer({ min: 1, max: 99 }), { minLength: n - 1, maxLength: n - 1 }).map((cuts) => {
            const sorted = [0, ...[...cuts].sort((a, b) => a - b), 100];
            return sorted.slice(1).map((v, i) => v - sorted[i]);
        }),
    );
const scoreArb = fc.integer({ min: 0, max: 20 }).map((n) => n / 2);
const scenarioArb = weightsArb.chain((weights) =>
    fc
        .array(fc.array(scoreArb, { minLength: weights.length, maxLength: weights.length }), { minLength: 1, maxLength: 3 })
        .map((scoresByGrader) => ({ criteria: crit(weights), scoresByGrader })),
);

describe("isValidScore", () => {
    it("chấp nhận 0..10 bước 0,5", () => {
        for (const n of [0, 0.5, 1, 7, 7.5, 9.5, 10]) expect(isValidScore(n)).toBe(true);
    });

    it("từ chối điểm sai bước, ngoài khoảng, NaN, Infinity", () => {
        for (const n of [7.3, 0.25, -0.5, 10.5, 11, -1, Number.NaN, Infinity, -Infinity]) expect(isValidScore(n)).toBe(false);
    });

    it("property: hợp lệ khi và chỉ khi nằm trong 0..10 và là bội của 0,5", async () => {
        await fc.assert(
            fc.property(fc.integer({ min: -40, max: 60 }), (k) => {
                const n = k / 4;
                expect(isValidScore(n)).toBe(n >= 0 && n <= 10 && k % 2 === 0);
            }),
        );
    });
});

describe("validateCriteriaWeights", () => {
    it("chấp nhận 3..8 tiêu chí tổng 100", () => {
        expect(validateCriteriaWeights([50, 30, 20])).toEqual({ ok: true });
        expect(validateCriteriaWeights([34, 33, 33])).toEqual({ ok: true });
        expect(validateCriteriaWeights([30, 20, 10, 10, 10, 10, 5, 5])).toEqual({ ok: true });
    });

    it("từ chối khi tổng khác 100", () => {
        for (const w of [[50, 30, 19], [50, 30, 21], [40, 30, 20]]) {
            const r = validateCriteriaWeights(w);
            expect(r.ok).toBe(false);
            if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
        }
    });

    it("từ chối khi quá ít hoặc quá nhiều tiêu chí", () => {
        expect(validateCriteriaWeights([]).ok).toBe(false);
        expect(validateCriteriaWeights([100]).ok).toBe(false);
        expect(validateCriteriaWeights([60, 40]).ok).toBe(false);
        expect(validateCriteriaWeights([20, 20, 10, 10, 10, 10, 10, 5, 5]).ok).toBe(false);
    });

    it("từ chối trọng số 0, âm, không nguyên, NaN", () => {
        expect(validateCriteriaWeights([50, 50, 0]).ok).toBe(false);
        expect(validateCriteriaWeights([60, 60, -20]).ok).toBe(false);
        expect(validateCriteriaWeights([50, 30.5, 19.5]).ok).toBe(false);
        expect(validateCriteriaWeights([50, 30, Number.NaN]).ok).toBe(false);
    });

    it("từ chối trọng số lớn hơn 100", () => {
        expect(validateCriteriaWeights([101, 1, -2]).ok).toBe(false);
    });

    it("property: bộ trọng số sinh hợp lệ luôn được chấp nhận; lệch tổng thì bị từ chối", async () => {
        await fc.assert(
            fc.property(weightsArb, (weights) => {
                expect(validateCriteriaWeights(weights).ok).toBe(true);
                const broken = [...weights];
                broken[0] += 1;
                expect(validateCriteriaWeights(broken).ok).toBe(false);
            }),
        );
    });
});

describe("aggregateScores", () => {
    it("ví dụ đặc tả: trọng số [50,30,20], điểm [8,7,9] → 7,9", () => {
        const criteria = crit([50, 30, 20]);
        const r = aggregateScores(criteria, entriesOf(criteria, [[8, 7, 9]]));
        expect(r.total).toBe(7.9);
        expect(r.gradersCount).toBe(1);
        expect(r.perCriterion).toEqual([
            { criterionId: "c1", avg: 8 },
            { criterionId: "c2", avg: 7 },
            { criterionId: "c3", avg: 9 },
        ]);
    });

    it("hai người chấm: lấy trung bình theo từng tiêu chí", () => {
        const criteria = crit([50, 30, 20]);
        const r = aggregateScores(criteria, entriesOf(criteria, [[8, 6, 10], [6, 8, 8]]));
        expect(r.gradersCount).toBe(2);
        expect(r.perCriterion.map((p) => p.avg)).toEqual([7, 7, 9]);
        expect(r.total).toBe(7.4);
    });

    it("ba người chấm: avg làm tròn 2 chữ số, tổng tính từ giá trị chính xác", () => {
        const criteria = crit([50, 30, 20]);
        const r = aggregateScores(criteria, entriesOf(criteria, [[7, 6, 6], [7, 6, 6], [8, 6, 6]]));
        expect(r.gradersCount).toBe(3);
        expect(r.perCriterion[0]).toEqual({ criterionId: "c1", avg: 7.33 });
        // (50 × 22/3 + 30×6 + 20×6) / 100 = 6,6667
        expect(r.total).toBe(6.67);
    });

    it("perCriterion theo thứ tự criteria đầu vào dù entries xáo trộn", () => {
        const criteria = crit([50, 30, 20]);
        const entries = entriesOf(criteria, [[8, 7, 9]]).reverse();
        expect(aggregateScores(criteria, entries).perCriterion.map((p) => p.criterionId)).toEqual(["c1", "c2", "c3"]);
    });

    it("làm tròn half-up tại biên .xx5 (không bị lỗi float)", () => {
        // avg c3 = 7,25; tổng chính xác = (33×7 + 33×7 + 34×7,25)/100 = 7,085 → 7,09
        const criteria = crit([33, 33, 34]);
        const r = aggregateScores(criteria, entriesOf(criteria, [[7, 7, 7], [7, 7, 7.5]]));
        expect(r.perCriterion[2].avg).toBe(7.25);
        expect(r.total).toBe(7.09);
    });

    it("điểm toàn 0 → tổng 0; toàn 10 → tổng 10", () => {
        const criteria = crit([40, 30, 30]);
        expect(aggregateScores(criteria, entriesOf(criteria, [[0, 0, 0]])).total).toBe(0);
        expect(aggregateScores(criteria, entriesOf(criteria, [[10, 10, 10]])).total).toBe(10);
    });

    it("lỗi VALIDATION khi người chấm thiếu tiêu chí", () => {
        const criteria = crit([50, 30, 20]);
        const entries = entriesOf(criteria, [[8, 7, 9]]).slice(0, 2);
        expectValidation(() => aggregateScores(criteria, entries));
    });

    it("lỗi VALIDATION khi một trong nhiều người chấm thiếu tiêu chí", () => {
        const criteria = crit([50, 30, 20]);
        const entries = [...entriesOf(criteria, [[8, 7, 9]]), ...entriesOf(criteria, [[6, 6, 6]]).slice(0, 2).map((e) => ({ ...e, graderId: "g2" }))];
        expectValidation(() => aggregateScores(criteria, entries));
    });

    it("lỗi VALIDATION với điểm không hợp lệ (7,3; -0,5; 10,5; NaN)", () => {
        const criteria = crit([50, 30, 20]);
        for (const bad of [7.3, -0.5, 10.5, Number.NaN]) {
            expectValidation(() => aggregateScores(criteria, entriesOf(criteria, [[8, bad, 9]])));
        }
    });

    it("lỗi VALIDATION với tiêu chí lạ", () => {
        const criteria = crit([50, 30, 20]);
        const entries = [...entriesOf(criteria, [[8, 7, 9]]), { criterionId: "khong-ton-tai", graderId: "g1", score: 5 }];
        expectValidation(() => aggregateScores(criteria, entries));
    });

    it("lỗi VALIDATION khi không có entry nào", () => {
        expectValidation(() => aggregateScores(crit([50, 30, 20]), []));
    });

    it("property: tổng luôn trong [0,10] và có tối đa 2 chữ số thập phân", async () => {
        await fc.assert(
            fc.property(scenarioArb, ({ criteria, scoresByGrader }) => {
                const { total, perCriterion } = aggregateScores(criteria, entriesOf(criteria, scoresByGrader));
                expect(total).toBeGreaterThanOrEqual(0);
                expect(total).toBeLessThanOrEqual(10);
                expect(hasAtMost2Decimals(total)).toBe(true);
                for (const p of perCriterion) expect(hasAtMost2Decimals(p.avg)).toBe(true);
            }),
        );
    });

    it("property: hoán vị thứ tự entries không đổi kết quả", async () => {
        await fc.assert(
            fc.property(
                scenarioArb.chain((s) => {
                    const entries = entriesOf(s.criteria, s.scoresByGrader);
                    return fc
                        .shuffledSubarray(entries, { minLength: entries.length, maxLength: entries.length })
                        .map((shuffled) => ({ ...s, entries, shuffled }));
                }),
                ({ criteria, entries, shuffled }) => {
                    expect(aggregateScores(criteria, shuffled)).toEqual(aggregateScores(criteria, entries));
                },
            ),
        );
    });

    it("property: tăng một điểm không làm giảm tổng", async () => {
        await fc.assert(
            fc.property(
                scenarioArb.filter((s) => s.scoresByGrader.some((row) => row.some((v) => v < 10))),
                fc.nat(),
                ({ criteria, scoresByGrader }, pick) => {
                    const slots = scoresByGrader.flatMap((row, g) => row.map((v, i) => ({ g, i, v }))).filter((s) => s.v < 10);
                    const target = slots[pick % slots.length];
                    const raised = scoresByGrader.map((row) => [...row]);
                    raised[target.g][target.i] += 0.5;
                    const before = aggregateScores(criteria, entriesOf(criteria, scoresByGrader)).total;
                    const after = aggregateScores(criteria, entriesOf(criteria, raised)).total;
                    expect(after).toBeGreaterThanOrEqual(before);
                },
            ),
        );
    });

    it("property: mọi tiêu chí cùng điểm s (mọi người chấm) → tổng = s", async () => {
        await fc.assert(
            fc.property(weightsArb, scoreArb, fc.integer({ min: 1, max: 3 }), (weights, s, graders) => {
                const criteria = crit(weights);
                const rows = Array.from({ length: graders }, () => weights.map(() => s));
                expect(aggregateScores(criteria, entriesOf(criteria, rows)).total).toBe(s);
            }),
        );
    });
});

describe("detectDisagreement", () => {
    const criteria = crit([50, 30, 20]);

    it("cảnh báo khi hai người chấm lệch đúng 3 điểm (ngưỡng mặc định)", () => {
        const r = detectDisagreement(entriesOf(criteria, [[8, 7, 9], [5, 7, 9]]));
        expect(r).toHaveLength(1);
        expect(r[0].criterionId).toBe("c1");
        expect(r[0].diff).toBe(3);
        expect([r[0].graderA, r[0].graderB].sort()).toEqual(["g1", "g2"]);
    });

    it("không cảnh báo khi lệch dưới 3 điểm", () => {
        expect(detectDisagreement(entriesOf(criteria, [[8, 7, 9], [5.5, 7, 9]]))).toEqual([]);
    });

    it("lệch hơn 3 điểm vẫn cảnh báo, diff là giá trị tuyệt đối", () => {
        const r = detectDisagreement(entriesOf(criteria, [[2, 7, 9], [8, 7, 9]]));
        expect(r).toHaveLength(1);
        expect(r[0].diff).toBe(6);
    });

    it("dùng ngưỡng tùy chỉnh", () => {
        const entries = entriesOf(criteria, [[8, 7, 9], [7, 5, 9]]);
        expect(detectDisagreement(entries, 2).map((d) => d.criterionId)).toEqual(["c2"]);
        expect(detectDisagreement(entries, 1).map((d) => d.criterionId).sort()).toEqual(["c1", "c2"]);
    });

    it("chỉ một người chấm thì không có cảnh báo", () => {
        expect(detectDisagreement(entriesOf(criteria, [[0, 10, 5]]))).toEqual([]);
    });

    it("ba người chấm: báo từng cặp lệch", () => {
        const r = detectDisagreement(entriesOf(criteria, [[10, 7, 9], [5, 7, 9], [9, 7, 9]]));
        const c1 = r.filter((d) => d.criterionId === "c1");
        // [10,5,9]: cặp (g1,g2)=5 và (g2,g3)=4 lệch >=3; (g1,g3)=1 không lệch
        expect(c1).toHaveLength(2);
        const pairs = c1.map((d) => `${[d.graderA, d.graderB].sort().join("-")}:${d.diff}`).sort();
        expect(pairs).toEqual(["g1-g2:5", "g2-g3:4"]);
    });

    it("danh sách rỗng → rỗng", () => {
        expect(detectDisagreement([])).toEqual([]);
    });

    it("property: mọi cảnh báo có diff >= ngưỡng và khớp điểm gốc", async () => {
        await fc.assert(
            fc.property(scenarioArb, fc.integer({ min: 1, max: 20 }).map((n) => n / 2), ({ criteria: cs, scoresByGrader }, threshold) => {
                const entries = entriesOf(cs, scoresByGrader);
                const result = detectDisagreement(entries, threshold);
                for (const d of result) {
                    expect(d.diff).toBeGreaterThanOrEqual(threshold);
                    const a = entries.find((e) => e.criterionId === d.criterionId && e.graderId === d.graderA)!;
                    const b = entries.find((e) => e.criterionId === d.criterionId && e.graderId === d.graderB)!;
                    expect(Math.abs(a.score - b.score)).toBe(d.diff);
                }
                // Số cặp lệch đúng bằng số cảnh báo
                let expected = 0;
                for (let g1 = 0; g1 < scoresByGrader.length; g1++) {
                    for (let g2 = g1 + 1; g2 < scoresByGrader.length; g2++) {
                        for (let i = 0; i < cs.length; i++) {
                            if (Math.abs(scoresByGrader[g1][i] - scoresByGrader[g2][i]) >= threshold) expected++;
                        }
                    }
                }
                expect(result).toHaveLength(expected);
            }),
        );
    });
});

describe("rankSubmissions", () => {
    // c1 trọng số 60, c2 trọng số 40
    const criteria = crit([60, 40]).concat([]);
    const t = (day: number) => new Date(Date.UTC(2026, 0, day));
    const item = (id: string, total: number, c1: number, c2: number, day = 1): RankInput => ({
        applicationId: id, total, perCriterion: { c1, c2 }, submittedAt: t(day),
    });
    const ids = (r: { applicationId: string }[]) => r.map((x) => x.applicationId);

    it("sắp theo tổng giảm dần, rank 1,2,3", () => {
        const r = rankSubmissions([item("a", 6, 6, 6), item("b", 9, 9, 9), item("c", 7.5, 7, 8)], criteria);
        expect(ids(r)).toEqual(["b", "c", "a"]);
        expect(r.map((x) => x.rank)).toEqual([1, 2, 3]);
    });

    it("bằng tổng: so điểm tiêu chí có trọng số cao hơn trước", () => {
        const r = rankSubmissions([item("low", 7, 6, 8.5), item("high", 7, 8, 5)], criteria);
        expect(ids(r)).toEqual(["high", "low"]);
    });

    it("bằng tổng và trọng số cao bằng nhau: so tiêu chí trọng số kế tiếp", () => {
        const r = rankSubmissions([item("a", 7, 7, 6), item("b", 7, 7, 8)], criteria);
        expect(ids(r)).toEqual(["b", "a"]);
    });

    it("trọng số bằng nhau thì so theo position tăng dần", () => {
        const eq: CriterionDef[] = [
            { id: "c1", weight: 50, position: 2 },
            { id: "c2", weight: 50, position: 1 },
        ];
        const r = rankSubmissions([item("a", 7, 9, 5), item("b", 7, 5, 9)], eq);
        expect(ids(r)).toEqual(["b", "a"]);
    });

    it("bằng mọi tiêu chí: nộp sớm hơn đứng trước", () => {
        const r = rankSubmissions([item("muon", 7, 7, 7, 5), item("som", 7, 7, 7, 2)], criteria);
        expect(ids(r)).toEqual(["som", "muon"]);
        expect(r.map((x) => x.rank)).toEqual([1, 2]);
    });

    it("giống hệt mọi tiêu chí và cùng thời điểm nộp → cùng hạng", () => {
        const r = rankSubmissions([item("a", 7, 7, 7, 3), item("b", 7, 7, 7, 3), item("c", 5, 5, 5, 1)], criteria);
        expect(r[0].rank).toBe(r[1].rank);
        expect(r[0].rank).toBe(1);
        expect(r[2].rank).toBeGreaterThan(r[1].rank);
    });

    it("thứ tự ổn định: bản ghi giống hệt giữ nguyên thứ tự đầu vào", () => {
        const r = rankSubmissions([item("a", 7, 7, 7), item("b", 7, 7, 7), item("c", 7, 7, 7)], criteria);
        expect(ids(r)).toEqual(["a", "b", "c"]);
    });

    it("danh sách rỗng → rỗng; một phần tử → rank 1", () => {
        expect(rankSubmissions([], criteria)).toEqual([]);
        expect(rankSubmissions([item("a", 7, 7, 7)], criteria)[0].rank).toBe(1);
    });

    it("không làm thay đổi mảng đầu vào và giữ nguyên các trường", () => {
        const input = [item("a", 6, 6, 6), item("b", 9, 9, 9)];
        const copy = [...input];
        const r = rankSubmissions(input, criteria);
        expect(input).toEqual(copy);
        expect(r.find((x) => x.applicationId === "b")).toMatchObject({ total: 9, perCriterion: { c1: 9, c2: 9 } });
    });

    it("property: là hoán vị đầu vào, tổng không tăng, rank không giảm và bắt đầu từ 1", async () => {
        const itemArb = fc.record({
            total: fc.integer({ min: 0, max: 1000 }).map((n) => n / 100),
            c1: scoreArb,
            c2: scoreArb,
            day: fc.integer({ min: 1, max: 28 }),
        });
        await fc.assert(
            fc.property(fc.array(itemArb, { maxLength: 12 }), (rows) => {
                const input = rows.map((r, i) => item(`a${i}`, r.total, r.c1, r.c2, r.day));
                const out = rankSubmissions(input, criteria);
                expect(ids(out).sort()).toEqual(ids(input).sort());
                for (let i = 1; i < out.length; i++) {
                    expect(out[i].total).toBeLessThanOrEqual(out[i - 1].total);
                    expect(out[i].rank).toBeGreaterThanOrEqual(out[i - 1].rank);
                }
                if (out.length > 0) expect(out[0].rank).toBe(1);
            }),
        );
    });

    it("property: xếp hạng không phụ thuộc thứ tự đầu vào khi các bản ghi khác biệt hoàn toàn", async () => {
        await fc.assert(
            fc.property(
                fc.uniqueArray(fc.integer({ min: 0, max: 1000 }), { minLength: 2, maxLength: 10 }).chain((totals) => {
                    const input = totals.map((tt, i) => item(`a${i}`, tt / 100, 5, 5, 1 + (i % 28)));
                    return fc.shuffledSubarray(input, { minLength: input.length, maxLength: input.length }).map((shuffled) => ({ input, shuffled }));
                }),
                ({ input, shuffled }) => {
                    expect(ids(rankSubmissions(shuffled, criteria))).toEqual(ids(rankSubmissions(input, criteria)));
                },
            ),
        );
    });
});
