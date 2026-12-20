import { Lock01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { cx } from "@/utils/cx";

export interface ForbiddenStateProps {
    /** Vai trò cần có, ví dụ "Doanh nghiệp". */
    requiredRole?: string;
    message?: string;
    homeHref?: string;
    className?: string;
}

export function ForbiddenState({ requiredRole, message, homeHref = "/", className }: ForbiddenStateProps) {
    const text = message ?? (requiredRole ? `Trang này chỉ dành cho tài khoản ${requiredRole}.` : "Tài khoản của bạn chưa có quyền xem trang này.");
    return (
        <div className={cx("flex flex-col items-center gap-4 px-4 py-12 text-center", className)}>
            <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-fg-quaternary">
                <Lock01 className="size-6" aria-hidden="true" />
            </span>
            <div className="flex max-w-sm flex-col gap-1">
                <h2 className="text-md font-semibold text-primary">Bạn không có quyền truy cập</h2>
                <p className="text-sm text-tertiary">{text}</p>
            </div>
            <Button href={homeHref} color="secondary" size="md">
                Về trang của bạn
            </Button>
        </div>
    );
}
