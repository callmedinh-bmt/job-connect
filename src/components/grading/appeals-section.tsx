"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { MessageAlertCircle, Send01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { TextArea } from "@/components/base/textarea/textarea";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter } from "@/components/shared/form-section";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import type { AppealRowItem } from "./types";

interface AppealsSectionProps {
    appeals: AppealRowItem[];
}

export function AppealsSection({ appeals }: AppealsSectionProps) {
    const router = useRouter();
    const toast = useToast();

    const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
    const [replyErrors, setReplyErrors] = useState<Record<string, string>>({});
    const [submittingId, setSubmittingId] = useState<string | null>(null);

    const handleSubmitReply = async (e: FormEvent, appealId: string) => {
        e.preventDefault();
        const reply = (replyDrafts[appealId] ?? "").trim();
        if (!reply) {
            setReplyErrors((prev) => ({ ...prev, [appealId]: "Vui lòng nhập nội dung phản hồi cho sinh viên." }));
            return;
        }
        setReplyErrors((prev) => {
            const next = { ...prev };
            delete next[appealId];
            return next;
        });
        setSubmittingId(appealId);
        try {
            await apiFetch(`/api/v1/grading/appeals/${appealId}/reply`, {
                method: "POST",
                body: { reply },
            });
            toast.success("Đã gửi phản hồi phúc tra. Nhà trường sẽ xem xét và đưa ra quyết định cuối cùng.");
            setReplyDrafts((prev) => {
                const next = { ...prev };
                delete next[appealId];
                return next;
            });
            router.refresh();
        } catch (err) {
            setReplyErrors((prev) => ({ ...prev, [appealId]: describeError(err) }));
        } finally {
            setSubmittingId(null);
        }
    };

    const openCount = appeals.filter((a) => a.status === "OPEN").length;

    return (
        <section
            aria-label="Yêu cầu phúc tra"
            className="flex flex-col gap-4 rounded-xl border border-secondary bg-primary p-5"
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 className="text-md font-semibold text-primary">
                        Yêu cầu phúc tra ({appeals.length})
                    </h2>
                    <p className="text-sm text-tertiary">
                        Sinh viên có thể gửi phúc tra sau khi công bố kết quả. Doanh nghiệp phản hồi để nhà trường xem xét quyết định cuối cùng.
                    </p>
                </div>
                {openCount > 0 && (
                    <span className="text-xs font-semibold text-warning-primary">
                        {openCount} yêu cầu đang chờ phản hồi
                    </span>
                )}
            </div>

            {appeals.length === 0 ? (
                <EmptyState
                    icon={MessageAlertCircle}
                    title="Chưa có yêu cầu phúc tra nào"
                    description="Nếu sinh viên gửi yêu cầu phúc tra sau khi công bố kết quả, danh sách sẽ hiển thị tại đây để bạn phản hồi."
                />
            ) : (
                <div className="flex flex-col gap-4">
                    {appeals.map((appeal) => {
                        const draftVal = replyDrafts[appeal.id] ?? "";
                        const errMsg = replyErrors[appeal.id];
                        const isSubmitting = submittingId === appeal.id;

                        return (
                            <article
                                key={appeal.id}
                                className="flex flex-col gap-3 rounded-xl border border-secondary bg-primary p-4"
                            >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div className="flex flex-col gap-0.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h3 className="text-sm font-semibold text-primary">
                                                {appeal.studentName}
                                            </h3>
                                            {appeal.studentCode && (
                                                <span className="text-xs text-tertiary">{appeal.studentCode}</span>
                                            )}
                                            {appeal.rank !== null && (
                                                <span className="tabular text-xs font-medium text-secondary">
                                                    Hạng #{appeal.rank}
                                                </span>
                                            )}
                                            {appeal.total !== null && (
                                                <span className="tabular text-xs font-medium text-secondary">
                                                    · {formatNumber(appeal.total, 2)}/10
                                                </span>
                                            )}
                                        </div>
                                        <p className="tabular text-xs text-tertiary">
                                            Gửi lúc {formatDateTime(appeal.createdAt)}
                                        </p>
                                    </div>
                                    <StatusBadge kind="appeal" status={appeal.status} size="sm" />
                                </div>

                                <div className="rounded-lg bg-secondary p-3 text-sm text-secondary">
                                    <p className="text-xs font-semibold text-tertiary">Lý do phúc tra của sinh viên</p>
                                    <p className="mt-1 whitespace-pre-wrap">{appeal.reason}</p>
                                </div>

                                {appeal.companyReply && (
                                    <div className="rounded-lg border border-secondary bg-primary p-3 text-sm text-secondary">
                                        <p className="text-xs font-semibold text-tertiary">Phản hồi của doanh nghiệp</p>
                                        <p className="mt-1 whitespace-pre-wrap">{appeal.companyReply}</p>
                                    </div>
                                )}

                                {appeal.resolution && (
                                    <div className="rounded-lg bg-secondary p-3 text-sm text-secondary">
                                        <p className="text-xs font-semibold text-tertiary">
                                            Quyết định của nhà trường
                                            {appeal.resolvedAt ? ` (${formatDateTime(appeal.resolvedAt)})` : ""}
                                        </p>
                                        <p className="mt-1 whitespace-pre-wrap">{appeal.resolution}</p>
                                    </div>
                                )}

                                {appeal.status === "OPEN" && (
                                    <form
                                        onSubmit={(e) => void handleSubmitReply(e, appeal.id)}
                                        className="flex flex-col gap-2 border-t border-secondary pt-3"
                                    >
                                        <TextArea
                                            label="Phản hồi của doanh nghiệp"
                                            placeholder="Giải thích rõ căn cứ chấm điểm theo rubric hoặc ghi nhận điểm cần điều chỉnh..."
                                            rows={3}
                                            value={draftVal}
                                            onChange={(val) => {
                                                setReplyDrafts((prev) => ({ ...prev, [appeal.id]: val }));
                                                if (replyErrors[appeal.id]) {
                                                    setReplyErrors((prev) => {
                                                        const next = { ...prev };
                                                        delete next[appeal.id];
                                                        return next;
                                                    });
                                                }
                                            }}
                                        />
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <CharCounter value={draftVal} max={3000} />
                                            <Button
                                                type="submit"
                                                color="primary"
                                                size="sm"
                                                iconLeading={Send01}
                                                isLoading={isSubmitting}
                                            >
                                                Gửi phản hồi
                                            </Button>
                                        </div>
                                        <FieldError message={errMsg} />
                                    </form>
                                )}
                            </article>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
