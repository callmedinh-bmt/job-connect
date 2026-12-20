import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { challengeDraftSchema, publicFilterSchema, reviewDecisionSchema, type ChallengeDraftInput } from "./dto";
import { validateForSubmission } from "./validation";

const HOUR = 3_600_000;
const BASE = new Date("2030-01-01T00:00:00.000Z").getTime();
const at = (hours: number) => new Date(BASE + hours * HOUR);
const DATE_KEYS = ["opensAt", "applyDeadline", "workStartsAt", "submitDeadline"];
const LIMITS = { maxEstimatedHours: 40 };

const SKILL_A = "11111111-1111-4111-8111-111111111111";
const SKILL_B = "22222222-2222-4222-8222-222222222222";

const criteria = (weights: number[]) => weights.map((weight, i) => ({ name: `Tiêu chí ${i + 1}`, description: "", category: "Chung", weight }));

/** Bản nháp hợp lệ: mở 0h, hạn ứng tuyển +48h, bắt đầu làm +72h, hạn nộp +240h, ước tính 10 giờ. */
function validDraft(over: Partial<ChallengeDraftInput> = {}): ChallengeDraftInput {
    return {
        title: "Bài toán tối ưu truy vấn",
        problem: "Tối ưu truy vấn chậm trên bảng đơn hàng",
        deliverables: "Mã nguồn và báo cáo",
        criteria: criteria([40, 30, 20, 10]),
        skills: [{ skillId: SKILL_A, kind: "REQUIRED", level: 3 }, { skillId: SKILL_B, kind: "PREFERRED", level: 2 }],
        candidateSlots: 5,
        positions: 2,
        opensAt: at(0),
        applyDeadline: at(48),
        workStartsAt: at(72),
        submitDeadline: at(240),
        estimatedHours: 10,
        ipOwnership: "STUDENT",
        ipTermsText: "",
        benefitMin: 1_000_000,
        benefitMax: 3_000_000,
        ...over,
    };
}

const keysOf = (draft: ChallengeDraftInput, limits = LIMITS) => Object.keys(validateForSubmission(draft, limits));

describe("validateForSubmission: bản nháp đầy đủ", () => {
    it("bản nháp hợp lệ không có lỗi", () => {
        expect(validateForSubmission(validDraft(), LIMITS)).toEqual({});
    });

    it("applyDeadline bằng workStartsAt vẫn hợp lệ (cho phép <=)", () => {
        expect(validateForSubmission(validDraft({ applyDeadline: at(72), workStartsAt: at(72) }), LIMITS)).toEqual({});
    });

    it("bản nháp rỗng trả về lỗi cho nhiều trường cùng lúc", () => {
        const keys = keysOf({});
        for (const k of ["problem", "deliverables", "criteria", "skills", "candidateSlots", "positions"]) expect(keys).toContain(k);
        for (const k of DATE_KEYS) expect(keys).toContain(k);
    });

    it("mỗi thông báo lỗi là chuỗi không rỗng", () => {
        for (const msg of Object.values(validateForSubmission({}, LIMITS))) {
            expect(typeof msg).toBe("string");
            expect(msg.trim().length).toBeGreaterThan(0);
        }
    });

    it("không làm thay đổi đầu vào (đối tượng bị đóng băng)", () => {
        const draft = validDraft();
        Object.freeze(draft);
        Object.freeze(draft.criteria);
        Object.freeze(draft.skills);
        const before = JSON.stringify(draft);
        expect(() => validateForSubmission(draft, LIMITS)).not.toThrow();
        expect(JSON.stringify(draft)).toBe(before);
    });
});

describe("validateForSubmission: mô tả vấn đề và sản phẩm cần nộp", () => {
    it.each([undefined, "", "   ", "\t\n", "\u3000"])("problem %j bị coi là thiếu", (problem) => {
        expect(keysOf(validDraft({ problem }))).toContain("problem");
    });

    it.each([undefined, "", "   "])("deliverables %j bị coi là thiếu", (deliverables) => {
        expect(keysOf(validDraft({ deliverables }))).toContain("deliverables");
    });

    it("problem có Unicode tiếng Việt và emoji là hợp lệ", () => {
        expect(keysOf(validDraft({ problem: "Tối ưu hệ thống đặt vé 🚆 – Đà Nẵng" }))).not.toContain("problem");
    });
});

describe("validateForSubmission: tiêu chí chấm", () => {
    it.each([[[100]], [[50, 50]], [[]]])("%j chỉ có dưới 3 tiêu chí thì lỗi criteria", (weights) => {
        expect(keysOf(validDraft({ criteria: criteria(weights) }))).toContain("criteria");
    });

    it("đúng 3 tiêu chí tổng 100 hợp lệ", () => {
        expect(keysOf(validDraft({ criteria: criteria([34, 33, 33]) }))).not.toContain("criteria");
    });

    it("đúng 8 tiêu chí tổng 100 hợp lệ", () => {
        expect(keysOf(validDraft({ criteria: criteria([12, 12, 12, 12, 13, 13, 13, 13]) }))).not.toContain("criteria");
    });

    it("9 tiêu chí tổng 100 bị chặn vì vượt tối đa 8", () => {
        expect(keysOf(validDraft({ criteria: criteria([11, 11, 11, 11, 11, 11, 11, 11, 12]) }))).toContain("criteria");
    });

    it.each([[[40, 30, 20, 9]], [[40, 30, 20, 11]], [[50, 40, 30]], [[1, 1, 1]]])("tổng trọng số %j khác 100 thì lỗi criteria", (weights) => {
        expect(keysOf(validDraft({ criteria: criteria(weights) }))).toContain("criteria");
    });

    it("không có criteria (undefined) thì lỗi criteria", () => {
        expect(keysOf(validDraft({ criteria: undefined }))).toContain("criteria");
    });
});

describe("validateForSubmission: kỹ năng", () => {
    it.each([[undefined], [[]]])("không có kỹ năng (%j) thì lỗi skills", (skills) => {
        expect(keysOf(validDraft({ skills }))).toContain("skills");
    });

    it("chỉ có kỹ năng PREFERRED thì lỗi skills", () => {
        expect(keysOf(validDraft({ skills: [{ skillId: SKILL_A, kind: "PREFERRED", level: 3 }] }))).toContain("skills");
    });

    it("một kỹ năng REQUIRED là đủ", () => {
        expect(keysOf(validDraft({ skills: [{ skillId: SKILL_A, kind: "REQUIRED", level: 1 }] }))).not.toContain("skills");
    });
});

describe("validateForSubmission: số suất", () => {
    it.each([0, undefined])("candidateSlots=%s thì lỗi candidateSlots", (candidateSlots) => {
        expect(keysOf(validDraft({ candidateSlots }))).toContain("candidateSlots");
    });

    it.each([0, undefined])("positions=%s thì lỗi positions", (positions) => {
        expect(keysOf(validDraft({ positions }))).toContain("positions");
    });

    it("positions lớn hơn candidateSlots thì lỗi positions", () => {
        expect(keysOf(validDraft({ candidateSlots: 3, positions: 4 }))).toContain("positions");
    });

    it("positions bằng candidateSlots hợp lệ và bằng 1 với 1 suất hợp lệ", () => {
        expect(validateForSubmission(validDraft({ candidateSlots: 3, positions: 3 }), LIMITS)).toEqual({});
        expect(validateForSubmission(validDraft({ candidateSlots: 1, positions: 1 }), LIMITS)).toEqual({});
    });
});

describe("validateForSubmission: mốc thời gian", () => {
    it.each(DATE_KEYS)("thiếu %s thì lỗi đúng trường đó", (key) => {
        expect(keysOf(validDraft({ [key]: null }))).toContain(key);
        expect(keysOf(validDraft({ [key]: undefined }))).toContain(key);
    });

    const wrongOrders: [string, Partial<ChallengeDraftInput>][] = [
        ["opensAt bằng applyDeadline", { opensAt: at(48) }],
        ["opensAt sau applyDeadline", { opensAt: at(49) }],
        ["applyDeadline sau workStartsAt", { applyDeadline: at(73) }],
        ["workStartsAt bằng submitDeadline", { workStartsAt: at(240) }],
        ["workStartsAt sau submitDeadline", { workStartsAt: at(300) }],
        ["đảo ngược hoàn toàn", { opensAt: at(240), applyDeadline: at(72), workStartsAt: at(48), submitDeadline: at(0) }],
        ["tất cả bằng nhau", { opensAt: at(0), applyDeadline: at(0), workStartsAt: at(0), submitDeadline: at(0) }],
    ];
    it.each(wrongOrders)("sai thứ tự: %s", (_name, over) => {
        const keys = keysOf(validDraft(over));
        expect(keys.some((k) => DATE_KEYS.includes(k))).toBe(true);
    });

    it("mốc chênh nhau đúng 1 mili giây vẫn hợp lệ nếu đúng thứ tự", () => {
        const draft = validDraft({
            opensAt: new Date(BASE), applyDeadline: new Date(BASE + 1), workStartsAt: new Date(BASE + 1),
            submitDeadline: new Date(BASE + 1 + 10 * HOUR),
        });
        expect(validateForSubmission(draft, LIMITS)).toEqual({});
    });

    it("hạn nộp cách workStartsAt đúng estimatedHours giờ là hợp lệ", () => {
        expect(validateForSubmission(validDraft({ estimatedHours: 10, submitDeadline: at(72 + 10) }), LIMITS)).toEqual({});
    });

    it("hạn nộp cách workStartsAt thiếu 1 mili giây so với estimatedHours giờ thì lỗi", () => {
        const keys = keysOf(validDraft({ estimatedHours: 10, submitDeadline: new Date(BASE + 82 * HOUR - 1) }));
        expect(keys.some((k) => DATE_KEYS.includes(k))).toBe(true);
    });

    it("estimatedHours=40 mà hạn nộp chỉ cách 39 giờ thì lỗi", () => {
        const keys = keysOf(validDraft({ estimatedHours: 40, submitDeadline: at(72 + 39) }));
        expect(keys.some((k) => DATE_KEYS.includes(k))).toBe(true);
    });
});

describe("validateForSubmission: giới hạn giờ ước tính", () => {
    it("đúng 40 giờ (mặc định) hợp lệ, 41 giờ lỗi estimatedHours", () => {
        expect(keysOf(validDraft({ estimatedHours: 40 }))).not.toContain("estimatedHours");
        expect(keysOf(validDraft({ estimatedHours: 41 }))).toContain("estimatedHours");
    });

    it("giới hạn chỉnh được: giới hạn 20 chặn 21 giờ và cho 20 giờ", () => {
        expect(keysOf(validDraft({ estimatedHours: 21 }), { maxEstimatedHours: 20 })).toContain("estimatedHours");
        expect(keysOf(validDraft({ estimatedHours: 20 }), { maxEstimatedHours: 20 })).not.toContain("estimatedHours");
    });

    it("giới hạn nâng lên 80: cho 60 giờ", () => {
        expect(keysOf(validDraft({ estimatedHours: 60 }), { maxEstimatedHours: 80 })).not.toContain("estimatedHours");
    });
});

describe("validateForSubmission: điều khoản sở hữu trí tuệ", () => {
    it.each(["COMPANY", "SHARED"] as const)("ipOwnership=%s mà ipTermsText rỗng hoặc toàn khoảng trắng thì lỗi ipTermsText", (ipOwnership) => {
        expect(keysOf(validDraft({ ipOwnership, ipTermsText: "" }))).toContain("ipTermsText");
        expect(keysOf(validDraft({ ipOwnership, ipTermsText: "   " }))).toContain("ipTermsText");
        expect(keysOf(validDraft({ ipOwnership, ipTermsText: undefined }))).toContain("ipTermsText");
    });

    it.each(["COMPANY", "SHARED"] as const)("ipOwnership=%s có điều khoản thì hợp lệ", (ipOwnership) => {
        expect(keysOf(validDraft({ ipOwnership, ipTermsText: "Doanh nghiệp giữ quyền sử dụng." }))).not.toContain("ipTermsText");
    });

    it("ipOwnership=STUDENT không cần điều khoản", () => {
        expect(keysOf(validDraft({ ipOwnership: "STUDENT", ipTermsText: "" }))).not.toContain("ipTermsText");
    });
});

describe("validateForSubmission: phúc lợi", () => {
    it("benefitMin lớn hơn benefitMax thì lỗi", () => {
        const keys = keysOf(validDraft({ benefitMin: 5_000_000, benefitMax: 1_000_000 }));
        expect(keys.some((k) => k === "benefitMin" || k === "benefitMax")).toBe(true);
    });

    it.each([
        [2_000_000, 2_000_000],
        [null, 1_000_000],
        [1_000_000, null],
        [null, null],
        [0, 0],
    ])("benefitMin=%s benefitMax=%s hợp lệ", (benefitMin, benefitMax) => {
        const keys = keysOf(validDraft({ benefitMin, benefitMax }));
        expect(keys).not.toContain("benefitMin");
        expect(keys).not.toContain("benefitMax");
    });
});

describe("validateForSubmission: property-based", () => {
    const exactHundred = fc.integer({ min: 3, max: 8 }).chain((n) =>
        fc.uniqueArray(fc.integer({ min: 1, max: 99 }), { minLength: n - 1, maxLength: n - 1 }).map((cuts) => {
            const sorted = [...cuts].sort((a, b) => a - b);
            return [...sorted, 100].map((c, i) => c - (i === 0 ? 0 : sorted[i - 1]!));
        }),
    );

    it("3..8 tiêu chí tổng đúng 100 luôn không có lỗi criteria", async () => {
        await fc.assert(fc.property(exactHundred, (weights) => {
            expect(weights.reduce((a, b) => a + b, 0)).toBe(100);
            return !keysOf(validDraft({ criteria: criteria(weights) })).includes("criteria");
        }));
    });

    it("tổng trọng số khác 100 (hoặc sai số lượng) luôn có lỗi criteria", async () => {
        await fc.assert(fc.property(fc.array(fc.integer({ min: 1, max: 100 }), { maxLength: 10 }), (weights) => {
            const valid = weights.length >= 3 && weights.length <= 8 && weights.reduce((a, b) => a + b, 0) === 100;
            return keysOf(validDraft({ criteria: criteria(weights) })).includes("criteria") === !valid;
        }));
    });

    it("estimatedHours vượt giới hạn thì lỗi, không vượt thì không lỗi estimatedHours", async () => {
        await fc.assert(fc.property(fc.integer({ min: 1, max: 400 }), fc.integer({ min: 1, max: 400 }), (hours, limit) => {
            const draft = validDraft({ estimatedHours: hours, submitDeadline: at(72 + 500) });
            return keysOf(draft, { maxEstimatedHours: limit }).includes("estimatedHours") === (hours > limit);
        }));
    });

    it("thứ tự mốc và khoảng cách tối thiểu: hợp lệ khi và chỉ khi đúng quy tắc", async () => {
        const offsets = fc.integer({ min: 0, max: 600 });
        await fc.assert(fc.property(offsets, offsets, offsets, offsets, fc.integer({ min: 1, max: 40 }), (o1, o2, o3, o4, hours) => {
            const draft = validDraft({ opensAt: at(o1), applyDeadline: at(o2), workStartsAt: at(o3), submitDeadline: at(o4), estimatedHours: hours });
            const result = validateForSubmission(draft, LIMITS);
            const shouldBeValid = o1 < o2 && o2 <= o3 && o3 < o4 && o4 - o3 >= hours;
            const dateErrors = Object.keys(result).filter((k) => DATE_KEYS.includes(k));
            return shouldBeValid ? Object.keys(result).length === 0 : dateErrors.length > 0;
        }));
    });

    it("positions vượt candidateSlots khi và chỉ khi có lỗi positions", async () => {
        await fc.assert(fc.property(fc.integer({ min: 1, max: 100 }), fc.integer({ min: 1, max: 100 }), (slots, positions) => {
            return keysOf(validDraft({ candidateSlots: slots, positions })).includes("positions") === (positions > slots);
        }));
    });

    it("hàm thuần: gọi hai lần cùng đầu vào cho cùng kết quả", async () => {
        await fc.assert(fc.property(fc.integer({ min: -5, max: 500 }), fc.string({ maxLength: 20 }), (hours, problem) => {
            const draft = validDraft({ estimatedHours: hours, problem });
            return JSON.stringify(validateForSubmission(draft, LIMITS)) === JSON.stringify(validateForSubmission(draft, LIMITS));
        }));
    });
});

describe("dto schemas (challengeDraftSchema, reviewDecisionSchema, publicFilterSchema)", () => {
    it("challengeDraftSchema chấp nhận đối tượng rỗng và trim tiêu đề", () => {
        expect(challengeDraftSchema.safeParse({}).success).toBe(true);
        const parsed = challengeDraftSchema.parse({ title: "  Bài toán tối ưu hóa hệ thống  " });
        expect(parsed.title).toBe("Bài toán tối ưu hóa hệ thống");
    });

    it("challengeDraftSchema từ chối tiêu đề ngắn hơn 8 ký tự, hơn 8 tiêu chí, hoặc trọng số không nguyên", () => {
        expect(challengeDraftSchema.safeParse({ title: "Ngắn" }).success).toBe(false);
        expect(challengeDraftSchema.safeParse({ criteria: criteria([10, 10, 10, 10, 10, 10, 10, 10, 20]) }).success).toBe(false);
        expect(challengeDraftSchema.safeParse({ criteria: [{ name: "Tiêu chí 1", weight: 33.5 }] }).success).toBe(false);
        expect(challengeDraftSchema.safeParse({ minGpa: 4.5 }).success).toBe(false);
    });

    it("reviewDecisionSchema bắt buộc reason không rỗng sau khi trim và mặc định checklist/sectionComments rỗng", () => {
        expect(reviewDecisionSchema.safeParse({ decision: "APPROVE", reason: "   " }).success).toBe(false);
        const ok = reviewDecisionSchema.parse({ decision: "REQUEST_CHANGES", reason: "  Cần bổ sung dữ liệu mẫu  " });
        expect(ok.reason).toBe("Cần bổ sung dữ liệu mẫu");
        expect(ok.checklist).toEqual({});
        expect(ok.sectionComments).toEqual({});
    });

    it("publicFilterSchema đặt giá trị mặc định sort=newest, limit=12 và chặn limit ngoài 1..50", () => {
        const def = publicFilterSchema.parse({});
        expect(def.sort).toBe("newest");
        expect(def.limit).toBe(12);
        expect(publicFilterSchema.safeParse({ limit: 0 }).success).toBe(false);
        expect(publicFilterSchema.safeParse({ limit: 51 }).success).toBe(false);
        expect(publicFilterSchema.safeParse({ sort: "invalid" }).success).toBe(false);
    });
});
