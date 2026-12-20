import type { ApplicationStatus, ChallengeStatus } from "./enums";
import { AppError } from "./errors";

/** Bảng chuyển trạng thái hợp lệ của bài toán (mục 4 của đặc tả). CANCELLED được xử lý riêng bởi canCancelChallenge. */
export const CHALLENGE_TRANSITIONS: Readonly<Record<ChallengeStatus, readonly ChallengeStatus[]>> = {
    DRAFT: ["PENDING_REVIEW"],
    PENDING_REVIEW: ["APPROVED", "CHANGES_REQUESTED", "REJECTED"],
    CHANGES_REQUESTED: ["PENDING_REVIEW"],
    REJECTED: [],
    APPROVED: ["OPEN"],
    OPEN: ["SCREENING"],
    SCREENING: ["IN_PROGRESS"],
    IN_PROGRESS: ["GRADING"],
    GRADING: ["CLOSED"],
    CLOSED: [],
    CANCELLED: [],
};

/** Chỉ các trạng thái từ DRAFT đến IN_PROGRESS (trừ REJECTED) mới được phép hủy. */
const CANCELLABLE_CHALLENGE_STATUSES: ReadonlySet<ChallengeStatus> = new Set([
    "DRAFT",
    "PENDING_REVIEW",
    "CHANGES_REQUESTED",
    "APPROVED",
    "OPEN",
    "SCREENING",
    "IN_PROGRESS",
]);

/** Bảng chuyển trạng thái hợp lệ của đơn ứng tuyển (mục 4). */
export const APPLICATION_TRANSITIONS: Readonly<Record<ApplicationStatus, readonly ApplicationStatus[]>> = {
    APPLIED: ["SHORTLISTED", "REJECTED", "WITHDRAWN"],
    SHORTLISTED: ["SUBMITTED", "WITHDRAWN", "FORFEITED"],
    SUBMITTED: ["GRADED"],
    GRADED: ["INTERVIEW", "SELECTED", "NOT_SELECTED"],
    INTERVIEW: ["SELECTED", "NOT_SELECTED"],
    SELECTED: [],
    NOT_SELECTED: [],
    REJECTED: [],
    FORFEITED: [],
    WITHDRAWN: [],
};

export function canTransitionChallenge(from: ChallengeStatus, to: ChallengeStatus): boolean {
    return CHALLENGE_TRANSITIONS[from].includes(to);
}

/** Hủy: chỉ từ DRAFT đến IN_PROGRESS và bắt buộc có lý do không rỗng (sau khi trim). */
export function canCancelChallenge(from: ChallengeStatus, reason: string | null | undefined): boolean {
    return CANCELLABLE_CHALLENGE_STATUSES.has(from) && typeof reason === "string" && reason.trim().length > 0;
}

export function canTransitionApplication(from: ApplicationStatus, to: ApplicationStatus): boolean {
    return APPLICATION_TRANSITIONS[from].includes(to);
}

/** Ném AppError("INVALID_TRANSITION") khi không hợp lệ. Dùng cho cả hủy (to = CANCELLED cần reason). */
export function assertChallengeTransition(from: ChallengeStatus, to: ChallengeStatus, reason?: string | null): void {
    if (to === "CANCELLED") {
        if (!canCancelChallenge(from, reason)) {
            throw new AppError("INVALID_TRANSITION", `Không thể hủy bài toán từ trạng thái ${from}`);
        }
        return;
    }
    if (!canTransitionChallenge(from, to)) {
        throw new AppError("INVALID_TRANSITION", `Không thể chuyển trạng thái bài toán từ ${from} sang ${to}`);
    }
}

export function assertApplicationTransition(from: ApplicationStatus, to: ApplicationStatus, reason?: string | null): void {
    if (!canTransitionApplication(from, to)) {
        throw new AppError("INVALID_TRANSITION", `Không thể chuyển trạng thái đơn từ ${from} sang ${to}`);
    }
    // Từ chối hồ sơ bắt buộc ghi rõ lý do để minh bạch với sinh viên
    if (to === "REJECTED" && (typeof reason !== "string" || reason.trim().length === 0)) {
        throw new AppError("VALIDATION", "Lý do từ chối không được để trống", { reason: "Bắt buộc nhập lý do" });
    }
}

/** Đơn đang chiếm một suất làm bài: đã được chọn (shortlistedAt != null) và chưa rút. */
export function holdsSlot(app: { shortlistedAt: Date | null; status: ApplicationStatus }): boolean {
    return app.shortlistedAt !== null && app.status !== "WITHDRAWN";
}
