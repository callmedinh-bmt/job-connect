import type { FC, ReactNode } from "react";
import { Inbox01 } from "@untitledui/icons";
import { cx } from "@/utils/cx";

export interface EmptyStateProps {
    title: string;
    /** Hướng dẫn bước tiếp theo, 1-2 câu. */
    description?: ReactNode;
    icon?: FC<{ className?: string }>;
    /** Nút hoặc liên kết bước tiếp theo. */
    action?: ReactNode;
    className?: string;
}

export function EmptyState({ title, description, icon: Icon = Inbox01, action, className }: EmptyStateProps) {
    return (
        <div className={cx("flex flex-col items-center gap-4 px-4 py-12 text-center", className)}>
            <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-fg-quaternary">
                <Icon className="size-6" aria-hidden="true" />
            </span>
            <div className="flex max-w-sm flex-col gap-1">
                <h2 className="text-md font-semibold text-primary">{title}</h2>
                {description && <p className="text-sm text-tertiary">{description}</p>}
            </div>
            {action}
        </div>
    );
}
