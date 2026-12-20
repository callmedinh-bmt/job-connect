"use client";

import { useRouter } from "next/navigation";
import { CheckCircle, RefreshCcw01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { StatCard } from "@/components/shared/stat-card";
import { formatDateTime } from "@/lib/datetime";
import { SimpleTable, type SimpleColumn } from "@/components/school/monitoring/simple-table";

export interface FailedJobRow {
    id: string;
    name: string;
    failedReason: string;
    attemptsMade: number;
    failedAt: string | null;
    data: string;
}

export interface QueueData {
    counts: { waiting: number; active: number; delayed: number; failed: number; completed: number };
    failed: FailedJobRow[];
}

const COLUMNS: SimpleColumn<FailedJobRow>[] = [
    {
        id: "job",
        label: "Công việc",
        cell: (r) => (
            <div className="flex min-w-0 flex-col gap-0.5">
                <code className="font-mono text-sm text-primary">{r.name}</code>
                <span className="tabular text-xs font-normal text-tertiary">Mã {r.id}</span>
            </div>
        ),
    },
    { id: "reason", label: "Lý do hỏng", cell: (r) => <span className="break-words text-error-primary">{r.failedReason}</span> },
    { id: "attempts", label: "Số lần thử", cell: (r) => <span className="tabular">{r.attemptsMade}</span> },
    { id: "at", label: "Thời điểm", cell: (r) => <span className="tabular">{formatDateTime(r.failedAt)}</span> },
    {
        id: "data",
        label: "Dữ liệu (đã ẩn thông tin nhạy cảm)",
        cell: (r) => (
            <details>
                <summary className="cursor-pointer rounded-sm text-sm font-semibold text-brand-secondary outline-brand focus-visible:outline-2 focus-visible:outline-offset-2">Xem</summary>
                <pre className="mt-2 max-h-40 max-w-md overflow-auto rounded-md bg-secondary p-2 text-xs break-words whitespace-pre-wrap text-secondary">{r.data}</pre>
            </details>
        ),
    },
];

export function QueuePanel({ queue }: { queue: QueueData | null }) {
    const router = useRouter();

    if (!queue) {
        return (
            <div className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
                <ErrorState title="Không đọc được hàng đợi" message="Dịch vụ hàng đợi không phản hồi. Kiểm tra Redis rồi thử lại." onRetry={() => router.refresh()} />
            </div>
        );
    }

    const { counts } = queue;
    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-2xl text-sm text-tertiary">Công việc nền như gửi email, tính điểm AI, xuất Excel. Công việc hỏng được thử lại tự động trước khi vào danh sách dưới đây.</p>
                <Button color="secondary" size="md" iconLeading={RefreshCcw01} onClick={() => router.refresh()}>Làm mới</Button>
            </div>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                <StatCard label="Đang chờ" value={counts.waiting} />
                <StatCard label="Đang chạy" value={counts.active} />
                <StatCard label="Hẹn giờ" value={counts.delayed} />
                <StatCard label="Hỏng" value={counts.failed} />
                <StatCard label="Đã xong" value={counts.completed} />
            </div>
            <SimpleTable
                caption="Công việc hỏng"
                columns={COLUMNS}
                rows={queue.failed.map((f) => ({ ...f }))}
                empty={<EmptyState icon={CheckCircle} title="Không có công việc hỏng" description="Mọi công việc nền đang chạy bình thường." />}
            />
        </div>
    );
}
