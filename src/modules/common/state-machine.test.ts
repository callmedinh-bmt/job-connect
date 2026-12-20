import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
    APPLICATION_STATUS,
    CHALLENGE_STATUS,
    type ApplicationStatus,
    type ChallengeStatus,
} from "./enums";
import { AppError } from "./errors";
import {
    assertApplicationTransition,
    assertChallengeTransition,
    canCancelChallenge,
    canTransitionApplication,
    canTransitionChallenge,
    holdsSlot,
} from "./state-machine";

// Đặc tả viết lại độc lập trong test (không đọc từ bảng của code).
const CHALLENGE_EDGES: [ChallengeStatus, ChallengeStatus][] = [
    ["DRAFT", "PENDING_REVIEW"],
    ["PENDING_REVIEW", "APPROVED"],
    ["PENDING_REVIEW", "CHANGES_REQUESTED"],
    ["PENDING_REVIEW", "REJECTED"],
    ["CHANGES_REQUESTED", "PENDING_REVIEW"],
    ["APPROVED", "OPEN"],
    ["OPEN", "SCREENING"],
    ["SCREENING", "IN_PROGRESS"],
    ["IN_PROGRESS", "GRADING"],
    ["GRADING", "CLOSED"],
];
const CANCELLABLE: ChallengeStatus[] = [
    "DRAFT", "PENDING_REVIEW", "CHANGES_REQUESTED", "APPROVED", "OPEN", "SCREENING", "IN_PROGRESS",
];
const NOT_CANCELLABLE: ChallengeStatus[] = ["REJECTED", "GRADING", "CLOSED", "CANCELLED"];

const APPLICATION_EDGES: [ApplicationStatus, ApplicationStatus][] = [
    ["APPLIED", "SHORTLISTED"],
    ["APPLIED", "REJECTED"],
    ["APPLIED", "WITHDRAWN"],
    ["SHORTLISTED", "SUBMITTED"],
    ["SHORTLISTED", "WITHDRAWN"],
    ["SHORTLISTED", "FORFEITED"],
    ["SUBMITTED", "GRADED"],
    ["GRADED", "INTERVIEW"],
    ["GRADED", "SELECTED"],
    ["GRADED", "NOT_SELECTED"],
    ["INTERVIEW", "SELECTED"],
    ["INTERVIEW", "NOT_SELECTED"],
];
const APPLICATION_FINAL: ApplicationStatus[] = ["REJECTED", "FORFEITED", "WITHDRAWN", "SELECTED", "NOT_SELECTED"];

const isChallengeEdge = (a: ChallengeStatus, b: ChallengeStatus) => CHALLENGE_EDGES.some(([x, y]) => x === a && y === b);
const isApplicationEdge = (a: ApplicationStatus, b: ApplicationStatus) => APPLICATION_EDGES.some(([x, y]) => x === a && y === b);

/** Gọi hàm và trả về lỗi ném ra (undefined nếu không ném). Dùng để kiểm tra đúng loại AppError, tránh pass nhầm do lỗi khác. */
function catchError(fn: () => unknown): unknown {
    try {
        fn();
    } catch (e) {
        return e;
    }
    return undefined;
}

function expectAppError(fn: () => unknown, codes: string[]): void {
    const err = catchError(fn);
    expect(err).toBeInstanceOf(AppError);
    expect(codes).toContain((err as AppError).code);
}

describe("canTransitionChallenge", () => {
    it.each(CHALLENGE_EDGES)("cho phép %s → %s", (from, to) => {
        expect(canTransitionChallenge(from, to)).toBe(true);
    });

    it("luồng chính đi từ DRAFT đến CLOSED", () => {
        const path: ChallengeStatus[] = [
            "DRAFT", "PENDING_REVIEW", "APPROVED", "OPEN", "SCREENING", "IN_PROGRESS", "GRADING", "CLOSED",
        ];
        for (let i = 0; i < path.length - 1; i++) {
            expect(canTransitionChallenge(path[i], path[i + 1])).toBe(true);
        }
    });

    it("CHANGES_REQUESTED không đi thẳng sang APPROVED", () => {
        expect(canTransitionChallenge("CHANGES_REQUESTED", "APPROVED")).toBe(false);
    });

    it("không có chuyển ngược", () => {
        expect(canTransitionChallenge("APPROVED", "PENDING_REVIEW")).toBe(false);
        expect(canTransitionChallenge("CLOSED", "GRADING")).toBe(false);
        expect(canTransitionChallenge("OPEN", "APPROVED")).toBe(false);
    });

    it("không chuyển sang chính nó", () => {
        for (const s of CHALLENGE_STATUS) expect(canTransitionChallenge(s, s)).toBe(false);
    });

    it("CANCELLED không đi qua canTransitionChallenge vì thiếu lý do", () => {
        for (const s of CHALLENGE_STATUS) expect(canTransitionChallenge(s, "CANCELLED")).toBe(false);
    });

    it("trạng thái cuối không đi tiếp", () => {
        for (const from of ["REJECTED", "CLOSED", "CANCELLED"] as const) {
            for (const to of CHALLENGE_STATUS) expect(canTransitionChallenge(from, to)).toBe(false);
        }
    });

    it("property: mọi cặp trạng thái chỉ hợp lệ khi nằm trong đặc tả", async () => {
        await fc.assert(
            fc.property(fc.constantFrom(...CHALLENGE_STATUS), fc.constantFrom(...CHALLENGE_STATUS), (a, b) => {
                expect(canTransitionChallenge(a, b)).toBe(isChallengeEdge(a, b));
            }),
        );
    });
});

describe("canCancelChallenge", () => {
    it.each(CANCELLABLE)("hủy được từ %s khi có lý do", (from) => {
        expect(canCancelChallenge(from, "Doanh nghiệp đổi kế hoạch")).toBe(true);
    });

    it.each(NOT_CANCELLABLE)("không hủy được từ %s", (from) => {
        expect(canCancelChallenge(from, "Lý do hợp lệ")).toBe(false);
    });

    it("không hủy khi thiếu lý do (null, undefined, rỗng, toàn khoảng trắng)", () => {
        for (const reason of [null, undefined, "", "   ", "\t\n"]) {
            for (const from of CANCELLABLE) expect(canCancelChallenge(from, reason)).toBe(false);
        }
    });

    it("lý do có khoảng trắng hai đầu nhưng còn nội dung vẫn hợp lệ", () => {
        expect(canCancelChallenge("OPEN", "  hết ngân sách  ")).toBe(true);
    });

    it("property: kết quả đúng với đặc tả cho mọi trạng thái và lý do", async () => {
        await fc.assert(
            fc.property(fc.constantFrom(...CHALLENGE_STATUS), fc.option(fc.string(), { nil: undefined }), (from, reason) => {
                const expected = CANCELLABLE.includes(from) && reason !== undefined && reason.trim().length > 0;
                expect(canCancelChallenge(from, reason)).toBe(expected);
            }),
        );
    });
});

describe("assertChallengeTransition", () => {
    it("không ném lỗi với chuyển hợp lệ", () => {
        for (const [a, b] of CHALLENGE_EDGES) {
            expect(catchError(() => assertChallengeTransition(a, b))).toBeUndefined();
        }
    });

    it("hủy với lý do không ném lỗi", () => {
        for (const from of CANCELLABLE) {
            expect(catchError(() => assertChallengeTransition(from, "CANCELLED", "Có lý do"))).toBeUndefined();
        }
    });

    it("ném AppError INVALID_TRANSITION khi chuyển sai", () => {
        expectAppError(() => assertChallengeTransition("CHANGES_REQUESTED", "APPROVED"), ["INVALID_TRANSITION"]);
        expectAppError(() => assertChallengeTransition("CLOSED", "OPEN"), ["INVALID_TRANSITION"]);
    });

    it("ném INVALID_TRANSITION khi hủy thiếu lý do", () => {
        expectAppError(() => assertChallengeTransition("OPEN", "CANCELLED"), ["INVALID_TRANSITION"]);
        expectAppError(() => assertChallengeTransition("OPEN", "CANCELLED", "  "), ["INVALID_TRANSITION"]);
    });

    it("ném INVALID_TRANSITION khi hủy từ trạng thái không được hủy", () => {
        for (const from of NOT_CANCELLABLE) {
            expectAppError(() => assertChallengeTransition(from, "CANCELLED", "Có lý do"), ["INVALID_TRANSITION"]);
        }
    });

    it("property: assert ném lỗi khi và chỉ khi can* trả false", async () => {
        await fc.assert(
            fc.property(fc.constantFrom(...CHALLENGE_STATUS), fc.constantFrom(...CHALLENGE_STATUS), (a, b) => {
                const err = catchError(() => assertChallengeTransition(a, b));
                if (isChallengeEdge(a, b)) expect(err).toBeUndefined();
                else expect(err).toBeInstanceOf(AppError);
            }),
        );
    });
});

describe("canTransitionApplication", () => {
    it.each(APPLICATION_EDGES)("cho phép %s → %s", (from, to) => {
        expect(canTransitionApplication(from, to)).toBe(true);
    });

    it("SHORTLISTED không bị loại thẳng (REJECTED)", () => {
        expect(canTransitionApplication("SHORTLISTED", "REJECTED")).toBe(false);
    });

    it("chỉ rút đơn (WITHDRAWN) được trước khi nộp bài", () => {
        expect(canTransitionApplication("APPLIED", "WITHDRAWN")).toBe(true);
        expect(canTransitionApplication("SHORTLISTED", "WITHDRAWN")).toBe(true);
        for (const from of ["SUBMITTED", "GRADED", "INTERVIEW"] as const) {
            expect(canTransitionApplication(from, "WITHDRAWN")).toBe(false);
        }
    });

    it("trạng thái cuối không đi tiếp", () => {
        for (const from of APPLICATION_FINAL) {
            for (const to of APPLICATION_STATUS) expect(canTransitionApplication(from, to)).toBe(false);
        }
    });

    it("không nhảy cóc bỏ qua bước", () => {
        expect(canTransitionApplication("APPLIED", "SUBMITTED")).toBe(false);
        expect(canTransitionApplication("SHORTLISTED", "GRADED")).toBe(false);
        expect(canTransitionApplication("SUBMITTED", "INTERVIEW")).toBe(false);
    });

    it("không chuyển ngược hay sang chính nó", () => {
        expect(canTransitionApplication("GRADED", "SUBMITTED")).toBe(false);
        expect(canTransitionApplication("INTERVIEW", "GRADED")).toBe(false);
        for (const s of APPLICATION_STATUS) expect(canTransitionApplication(s, s)).toBe(false);
    });

    it("property: mọi cặp trạng thái chỉ hợp lệ khi nằm trong đặc tả", async () => {
        await fc.assert(
            fc.property(fc.constantFrom(...APPLICATION_STATUS), fc.constantFrom(...APPLICATION_STATUS), (a, b) => {
                expect(canTransitionApplication(a, b)).toBe(isApplicationEdge(a, b));
            }),
        );
    });
});

describe("assertApplicationTransition", () => {
    it("không ném lỗi với chuyển hợp lệ", () => {
        for (const [a, b] of APPLICATION_EDGES) {
            const reason = b === "REJECTED" ? "Không đáp ứng yêu cầu" : undefined;
            expect(catchError(() => assertApplicationTransition(a, b, reason))).toBeUndefined();
        }
    });

    it("ném AppError INVALID_TRANSITION khi chuyển sai", () => {
        expectAppError(() => assertApplicationTransition("SHORTLISTED", "REJECTED", "Có lý do"), ["INVALID_TRANSITION"]);
        expectAppError(() => assertApplicationTransition("SELECTED", "INTERVIEW"), ["INVALID_TRANSITION"]);
        expectAppError(() => assertApplicationTransition("SUBMITTED", "WITHDRAWN"), ["INVALID_TRANSITION"]);
    });

    it("loại hồ sơ (REJECTED) bắt buộc có lý do không rỗng", () => {
        for (const reason of [undefined, null, "", "   "]) {
            expectAppError(() => assertApplicationTransition("APPLIED", "REJECTED", reason), ["INVALID_TRANSITION", "VALIDATION"]);
        }
    });

    it("property: assert ném lỗi khi cặp không hợp lệ", async () => {
        await fc.assert(
            fc.property(fc.constantFrom(...APPLICATION_STATUS), fc.constantFrom(...APPLICATION_STATUS), (a, b) => {
                const err = catchError(() => assertApplicationTransition(a, b, "Lý do"));
                if (isApplicationEdge(a, b)) expect(err).toBeUndefined();
                else expect(err).toBeInstanceOf(AppError);
            }),
        );
    });
});

describe("holdsSlot", () => {
    const shortlisted = new Date("2026-01-01T00:00:00Z");

    it("true khi đã được chọn và chưa rút", () => {
        for (const status of APPLICATION_STATUS.filter((s) => s !== "WITHDRAWN")) {
            expect(holdsSlot({ shortlistedAt: shortlisted, status })).toBe(true);
        }
    });

    it("false khi chưa được chọn (shortlistedAt = null)", () => {
        expect(holdsSlot({ shortlistedAt: null, status: "APPLIED" })).toBe(false);
    });

    it("false khi đã rút dù từng được chọn", () => {
        expect(holdsSlot({ shortlistedAt: shortlisted, status: "WITHDRAWN" })).toBe(false);
    });

    it("property: true khi và chỉ khi shortlistedAt != null và status != WITHDRAWN", async () => {
        await fc.assert(
            fc.property(
                fc.option(fc.date({ noInvalidDate: true }), { nil: null }),
                fc.constantFrom(...APPLICATION_STATUS),
                (shortlistedAt, status) => {
                    expect(holdsSlot({ shortlistedAt, status })).toBe(shortlistedAt !== null && status !== "WITHDRAWN");
                },
            ),
        );
    });
});
