"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, Clock } from "@untitledui/icons";
import { BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { TextArea } from "@/components/base/textarea/textarea";
import { useToast } from "@/components/shared/toast";
import { describeError, useApiMutation } from "@/components/shared/use-api";
import { formatDateTime } from "@/lib/datetime";
import { ROLE_LABEL } from "@/modules/common/labels";

export interface AiFeedbackRow {
    id: string;
    userName: string;
    userRole: "STUDENT" | "COMPANY" | "SCHOOL";
    challengeTitle: string;
    studentCode: string | null;
    message: string;
    status: "OPEN" | "REVIEWED";
    createdAt: string;
}

function FeedbackItem({ item }: { item: AiFeedbackRow }) {
    const router = useRouter();
    const toast = useToast();
    const [open, setOpen] = useState(false);
    const [note, setNote] = useState("");
    const mutation = useApiMutation<{ note?: string }>(`/api/v1/school/ai/feedback/${item.id}/review`);

    const review = async () => {
        try {
            await mutation.run({ note: note.trim() || undefined });
            toast.success("Đã đánh dấu phản hồi là đã xem.");
            setOpen(false);
            router.refresh();
        } catch (e) {
            toast.error(describeError(e));
        }
    };

    return (
        <li className="flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                    <p className="text-sm font-semibold text-primary">
                        {item.challengeTitle}
                        {item.studentCode ? <span className="tabular font-normal text-tertiary"> · MSSV {item.studentCode}</span> : null}
                    </p>
                    <p className="text-xs text-tertiary">
                        {item.userName} ({ROLE_LABEL[item.userRole]}) · <span className="tabular">{formatDateTime(item.createdAt)}</span>
                    </p>
                </div>
                {item.status === "OPEN" ? (
                    <BadgeWithIcon color="warning" size="sm" iconLeading={Clock}>Chưa xem</BadgeWithIcon>
                ) : (
                    <BadgeWithIcon color="success" size="sm" iconLeading={CheckCircle}>Đã xem</BadgeWithIcon>
                )}
            </div>
            <p className="max-w-3xl text-sm whitespace-pre-line text-secondary">{item.message}</p>
            {item.status === "OPEN" && !open && (
                <div>
                    <Button color="secondary" size="sm" onClick={() => setOpen(true)}>Đánh dấu đã xem</Button>
                </div>
            )}
            {item.status === "OPEN" && open && (
                <form
                    className="flex max-w-xl flex-col gap-3"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void review();
                    }}
                >
                    <TextArea label="Ghi chú (không bắt buộc)" rows={2} value={note} onChange={setNote} placeholder="Ví dụ: Đã kiểm tra, điểm đúng theo trọng số hiện hành." />
                    <div className="flex flex-wrap gap-3">
                        <Button type="submit" size="sm" isLoading={mutation.isLoading}>Xác nhận đã xem</Button>
                        <Button color="tertiary" size="sm" isDisabled={mutation.isLoading} onClick={() => setOpen(false)}>Hủy</Button>
                    </div>
                </form>
            )}
        </li>
    );
}

export function AiFeedbackList({ items }: { items: AiFeedbackRow[] }) {
    return (
        <ul aria-label="Phản hồi điểm chưa đúng" className="divide-y divide-secondary rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
            {items.map((i) => (
                <FeedbackItem key={i.id} item={i} />
            ))}
        </ul>
    );
}
