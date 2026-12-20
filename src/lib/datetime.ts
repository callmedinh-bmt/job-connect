const TZ = "Asia/Ho_Chi_Minh";

const dateTime = new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const dateOnly = new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" });

export const formatDateTime = (d: Date | string | null | undefined): string => (d ? dateTime.format(new Date(d)) : "—");
export const formatDate = (d: Date | string | null | undefined): string => (d ? dateOnly.format(new Date(d)) : "—");

/** Số kiểu Việt: dấu phẩy thập phân (7,9). */
export const formatNumber = (n: number | string | null | undefined, digits = 0): string =>
    n === null || n === undefined || n === "" ? "—" : Number(n).toLocaleString("vi-VN", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const formatVnd = (n: number | null | undefined): string => (n == null ? "—" : `${n.toLocaleString("vi-VN")} ₫`);

/** "còn 3 ngày", "còn 5 giờ", "đã quá hạn". */
export function timeLeft(to: Date | string | null | undefined, now = new Date()): string {
    if (!to) return "—";
    const ms = new Date(to).getTime() - now.getTime();
    if (ms <= 0) return "đã quá hạn";
    const h = Math.floor(ms / 3_600_000);
    if (h < 1) return `còn ${Math.max(1, Math.floor(ms / 60_000))} phút`;
    if (h < 48) return `còn ${h} giờ`;
    return `còn ${Math.floor(h / 24)} ngày`;
}

export const addDays = (d: Date, days: number): Date => new Date(d.getTime() + days * 86_400_000);

/** Đổi Date hoặc chuỗi thời gian (kết quả SQL thô) sang ISO để truyền xuống Client Component. */
export function toIso(value: Date | string): string {
    return new Date(value).toISOString();
}
