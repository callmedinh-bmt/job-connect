import { formatDateTime } from "@/lib/datetime";

export interface TimelineItem {
    id: string;
    title: string;
    /** Người thực hiện (tên hiển thị). */
    actor?: string | null;
    /** ISO string hoặc Date; hiển thị giờ Việt Nam. */
    at: string | Date;
    reason?: string | null;
}

export interface TimelineProps {
    items: TimelineItem[];
    /** Tên danh sách cho trình đọc màn hình. */
    label?: string;
}

export function Timeline({ items, label = "Dòng thời gian trạng thái" }: TimelineProps) {
    if (items.length === 0) return <p className="text-sm text-tertiary">Chưa có hoạt động nào.</p>;

    return (
        <ol aria-label={label} className="flex flex-col">
            {items.map((item, i) => (
                <li key={item.id} className="relative flex gap-3 pb-6 last:pb-0">
                    {i < items.length - 1 && <span aria-hidden="true" className="absolute top-5 left-[7px] h-[calc(100%-1rem)] w-px bg-border-secondary" />}
                    <span aria-hidden="true" className={`mt-1.5 size-[15px] shrink-0 rounded-full ring-4 ring-bg-primary ${i === 0 ? "bg-brand-solid" : "bg-quaternary"}`} />
                    <div className="flex min-w-0 flex-col gap-0.5">
                        <p className="text-sm font-semibold text-primary">{item.title}</p>
                        <p className="tabular text-sm text-tertiary">
                            <time dateTime={new Date(item.at).toISOString()}>{formatDateTime(item.at)}</time>
                            {item.actor ? ` · ${item.actor}` : ""}
                        </p>
                        {item.reason && <p className="mt-1 text-sm text-secondary">Lý do: {item.reason}</p>}
                    </div>
                </li>
            ))}
        </ol>
    );
}
