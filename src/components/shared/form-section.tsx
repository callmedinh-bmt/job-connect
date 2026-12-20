import type { ReactNode } from "react";
import { cx } from "@/utils/cx";

export interface FormSectionProps {
    title: string;
    description?: ReactNode;
    /** Ví dụ minh họa cho người nhập. */
    example?: ReactNode;
    children: ReactNode;
    className?: string;
}

/** Nhóm mục trong form: tiêu đề + gợi ý bên trái, ô nhập bên phải (xếp dọc trên mobile). */
export function FormSection({ title, description, example, children, className }: FormSectionProps) {
    return (
        <section className={cx("grid grid-cols-1 gap-4 border-b border-secondary py-6 last:border-b-0 lg:grid-cols-[18rem_1fr] lg:gap-8", className)}>
            <div className="flex flex-col gap-1">
                <h2 className="text-md font-semibold text-primary">{title}</h2>
                {description && <p className="text-sm text-tertiary">{description}</p>}
                {example && <p className="mt-1 text-sm text-quaternary">Ví dụ: {example}</p>}
            </div>
            <div className="flex min-w-0 flex-col gap-5">{children}</div>
        </section>
    );
}

export interface CharCounterProps {
    value: string;
    max: number;
    className?: string;
}

/** Đếm ký tự; chuyển sang báo lỗi (kèm chữ) khi vượt giới hạn. */
export function CharCounter({ value, max, className }: CharCounterProps) {
    const over = value.length > max;
    return (
        <p className={cx("tabular text-sm", over ? "text-error-primary" : "text-tertiary", className)} aria-live="polite">
            {value.length}/{max} ký tự{over ? ` (vượt ${value.length - max})` : ""}
        </p>
    );
}
