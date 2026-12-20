import { AlertCircle } from "@untitledui/icons";
import { cx } from "@/utils/cx";

export interface FieldErrorProps {
    /** Gắn với aria-describedby của ô nhập. */
    id?: string;
    message?: string | null;
    className?: string;
}

/** Lỗi ngay tại ô: có biểu tượng và chữ, không chỉ dựa vào màu. */
export function FieldError({ id, message, className }: FieldErrorProps) {
    // Vùng aria-live luôn có trong DOM để lỗi mới xuất hiện được đọc lên.
    return (
        <p id={id} aria-live="polite" className={cx(message ? "flex items-start gap-1.5 text-sm text-error-primary" : "hidden", className)}>
            {message && (
                <>
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>{message}</span>
                </>
            )}
        </p>
    );
}
