import type { ReactNode } from "react";
import { cx } from "@/utils/cx";

export interface PageHeaderProps {
    title: string;
    description?: ReactNode;
    /** Badge trạng thái đặt cạnh tiêu đề (ví dụ <StatusBadge />). */
    badge?: ReactNode;
    /** Nhóm nút hành động chính, nằm bên phải trên màn hình rộng. */
    actions?: ReactNode;
    className?: string;
}

/** Tiêu đề trang: tiêu đề ở trên cùng bên trái, hành động chính bên phải. */
export function PageHeader({ title, description, badge, actions, className }: PageHeaderProps) {
    return (
        <header className={cx("flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between", className)}>
            <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h1 className="text-xl font-semibold text-primary md:text-display-xs">{title}</h1>
                    {badge}
                </div>
                {description && <p className="max-w-3xl text-sm text-tertiary md:text-md">{description}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
        </header>
    );
}
