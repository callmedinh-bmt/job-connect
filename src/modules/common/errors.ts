/** Lỗi nghiệp vụ có mã ổn định để API trả về dạng { error: { code, message, fields?, requestId } }. */
export type ErrorCode =
    | "VALIDATION" | "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT"
    | "INVALID_TRANSITION" | "RATE_LIMITED" | "QUOTA_EXCEEDED" | "DEADLINE_PASSED" | "INTERNAL";

export class AppError extends Error {
    constructor(
        public readonly code: ErrorCode,
        message: string,
        public readonly fields?: Record<string, string>,
    ) {
        super(message);
        this.name = "AppError";
    }
    get status(): number {
        const map: Record<ErrorCode, number> = {
            VALIDATION: 400, UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409,
            INVALID_TRANSITION: 409, RATE_LIMITED: 429, QUOTA_EXCEEDED: 409, DEADLINE_PASSED: 409, INTERNAL: 500,
        };
        return map[this.code];
    }
}
