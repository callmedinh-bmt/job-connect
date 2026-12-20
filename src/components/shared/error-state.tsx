"use client";

import { AlertCircle, RefreshCcw01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { cx } from "@/utils/cx";

export interface ErrorStateProps {
    title?: string;
    message?: string;
    /** Mã lỗi (digest của Next hoặc requestId) để người dùng báo cho quản trị. */
    reference?: string;
    onRetry?: () => void;
    isRetrying?: boolean;
    className?: string;
}

export function ErrorState({ title = "Không tải được nội dung", message = "Đã có lỗi xảy ra. Hãy thử lại sau ít phút.", reference, onRetry, isRetrying, className }: ErrorStateProps) {
    return (
        <div role="alert" className={cx("flex flex-col items-center gap-4 px-4 py-12 text-center", className)}>
            <span className="flex size-12 items-center justify-center rounded-full bg-error-secondary text-fg-error-primary">
                <AlertCircle className="size-6" aria-hidden="true" />
            </span>
            <div className="flex max-w-sm flex-col gap-1">
                <h2 className="text-md font-semibold text-primary">{title}</h2>
                <p className="text-sm text-tertiary">{message}</p>
                {reference && <p className="tabular text-xs text-quaternary">Mã lỗi: {reference}</p>}
            </div>
            {onRetry && (
                <Button color="secondary" size="md" iconLeading={RefreshCcw01} onClick={onRetry} isLoading={isRetrying}>
                    Thử lại
                </Button>
            )}
        </div>
    );
}
