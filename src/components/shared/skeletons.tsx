import { cx } from "@/utils/cx";

/** Khối xám nhấp nháy; tắt hoạt ảnh khi người dùng chọn giảm chuyển động. */
function Bone({ className }: { className?: string }) {
    return <div aria-hidden="true" className={cx("animate-pulse rounded-md bg-tertiary motion-reduce:animate-none", className)} />;
}

const loadingProps = { role: "status", "aria-busy": true, "aria-label": "Đang tải" } as const;

/** Skeleton của một trang: tiêu đề + hàng thẻ + khối nội dung, cùng bố cục với trang thật. */
export function PageSkeleton() {
    return (
        <div {...loadingProps} className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
                <Bone className="h-8 w-64 max-w-full" />
                <Bone className="h-4 w-96 max-w-full" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 4 }, (_, i) => (
                    <CardSkeleton key={i} />
                ))}
            </div>
            <TableSkeleton />
        </div>
    );
}

export function TableSkeleton({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
    return (
        <div {...loadingProps} className="overflow-hidden rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
            <div className="flex items-center justify-between border-b border-secondary p-4">
                <Bone className="h-5 w-40" />
                <Bone className="h-9 w-28" />
            </div>
            <div className="flex flex-col divide-y divide-secondary">
                {Array.from({ length: rows }, (_, r) => (
                    <div key={r} className="grid items-center gap-4 p-4" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
                        {Array.from({ length: columns }, (_, c) => (
                            <Bone key={c} className="h-4 w-full" />
                        ))}
                    </div>
                ))}
            </div>
        </div>
    );
}

export function CardSkeleton({ className }: { className?: string }) {
    return (
        <div {...loadingProps} className={cx("flex flex-col gap-3 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary", className)}>
            <Bone className="h-4 w-24" />
            <Bone className="h-8 w-32" />
            <Bone className="h-4 w-40 max-w-full" />
        </div>
    );
}
