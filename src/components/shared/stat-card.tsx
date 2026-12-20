import type { FC, ReactNode } from "react";
import { ArrowDown, ArrowUp } from "@untitledui/icons";
import { formatNumber } from "@/lib/datetime";
import { cx } from "@/utils/cx";

export interface StatCardProps {
    label: string;
    /** Giá trị đã định dạng, hoặc số (sẽ định dạng kiểu Việt). */
    value: string | number;
    /** Thay đổi so với kỳ trước, đơn vị %. Dương là tăng, âm là giảm. */
    delta?: number;
    /** Ví dụ "so với tháng trước". */
    deltaLabel?: string;
    /** Khi true, giảm là tốt (ví dụ thời gian chờ): đổi màu tương ứng. */
    lowerIsBetter?: boolean;
    hint?: ReactNode;
    icon?: FC<{ className?: string }>;
    className?: string;
}

export function StatCard({ label, value, delta, deltaLabel = "so với kỳ trước", lowerIsBetter, hint, icon: Icon, className }: StatCardProps) {
    const isUp = delta !== undefined && delta > 0;
    const isDown = delta !== undefined && delta < 0;
    const good = lowerIsBetter ? isDown : isUp;
    const DeltaIcon = isDown ? ArrowDown : ArrowUp;

    return (
        <div className={cx("flex flex-col gap-3 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary", className)}>
            <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-tertiary">{label}</p>
                {Icon && <Icon className="size-5 text-fg-quaternary" aria-hidden="true" />}
            </div>
            <p className="tabular text-display-sm font-semibold text-primary">{typeof value === "number" ? formatNumber(value) : value}</p>
            {delta !== undefined && (
                <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-tertiary">
                    {delta !== 0 && <DeltaIcon className={cx("size-4", good ? "text-fg-success-secondary" : "text-fg-error-secondary")} aria-hidden="true" />}
                    <span className={cx("tabular font-medium", delta === 0 ? "text-tertiary" : good ? "text-success-primary" : "text-error-primary")}>
                        {delta === 0 ? "Không đổi" : `${isUp ? "Tăng" : "Giảm"} ${formatNumber(Math.abs(delta), 1)}%`}
                    </span>
                    <span>{deltaLabel}</span>
                </p>
            )}
            {hint && <p className="text-sm text-tertiary">{hint}</p>}
        </div>
    );
}
