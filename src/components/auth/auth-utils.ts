import type { UserRole } from "@/modules/common/enums";

const HOME_MAP: Record<UserRole, string> = {
    STUDENT: "/student",
    COMPANY: "/company",
    SCHOOL: "/school",
};

/** Trang chủ theo vai trò (bản client-safe của homeFor). */
export function roleHome(role?: string | null): string {
    if (role && role in HOME_MAP) {
        return HOME_MAP[role as UserRole];
    }
    return "/student";
}

/** Chỉ chấp nhận đường dẫn nội bộ bắt đầu bằng "/" và không bắt đầu bằng "//". */
export function safeNextPath(next?: string | null): string | null {
    if (!next) return null;
    const trimmed = next.trim();
    if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
        return null;
    }
    return trimmed;
}

export function mapAuthError(error?: { code?: string; message?: string; status?: number } | null): string {
    if (!error) return "Có lỗi xảy ra. Vui lòng thử lại.";
    if (error.status === 429 || error.code === "TOO_MANY_REQUESTS") {
        return "Bạn thao tác quá nhanh. Vui lòng chờ một phút rồi thử lại.";
    }
    switch (error.code) {
        case "INVALID_EMAIL_OR_PASSWORD":
            return "Email hoặc mật khẩu chưa đúng.";
        case "EMAIL_NOT_VERIFIED":
            return "Email chưa được xác minh. Hãy kiểm tra hộp thư để xác minh trước khi đăng nhập.";
        case "USER_ALREADY_EXISTS":
        case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
            return "Email này đã được đăng ký.";
        case "INVALID_TOKEN":
        case "TOKEN_EXPIRED":
            return "Liên kết không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu gửi lại.";
        case "PASSWORD_TOO_SHORT":
            return "Mật khẩu cần ít nhất 8 ký tự.";
        default: {
            const msg = error.message ?? "";
            if (msg.toLowerCase().includes("khóa") || msg.toLowerCase().includes("locked")) {
                return "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ nhà trường.";
            }
            if (msg.toLowerCase().includes("email not verified")) {
                return "Email chưa được xác minh. Hãy kiểm tra hộp thư để xác minh trước khi đăng nhập.";
            }
            return msg || "Có lỗi xảy ra. Vui lòng thử lại.";
        }
    }
}
