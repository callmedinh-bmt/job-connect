"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle, ChevronRight, Clock } from "@untitledui/icons";
import { BadgeWithIcon } from "@/components/base/badges/badges";
import { Dialog, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { Button } from "@/components/base/buttons/button";
import { TextArea } from "@/components/base/textarea/textarea";
import { useToast } from "@/components/shared/toast";
import { describeError, useApiMutation } from "@/components/shared/use-api";
import { formatDateTime } from "@/lib/datetime";
import { ROLE_LABEL } from "@/modules/common/labels";
import { formatNumber } from "@/lib/datetime";

export interface AiFeedbackRow {
    id: string;
    userName: string;
    userRole: "STUDENT" | "COMPANY" | "SCHOOL";
    challengeTitle: string;
    challengeId: string;
    studentCode: string | null;
    message: string;
    status: "OPEN" | "REVIEWED";
    createdAt: string;
    /** Điểm AI bị báo sai; null nếu chưa còn dữ liệu điểm. */
    score: AiFeedbackScore | null;
}

export interface AiFeedbackScore {
    isSnapshot: boolean;
    fitScore: number;
    potentialScore: number | null;
    algorithmVersion: number;
    components: { key: string; label: string; score: number | null; weight: number }[];
    matchedSkills: string[];
    missingSkills: string[];
    missingData: string[];
}

const SkillList = ({ label, items }: { label: string; items: string[] }) =>
    items.length === 0 ? null : (
        <p className="text-sm text-secondary">
            <span className="font-medium text-primary">{label}: </span>
            {items.join(", ")}
        </p>
    );

/** Điểm AI đã tính: tổng điểm và từng thành phần, để thấy điểm thấp/cao bất thường ở đâu. */
function ScoreDetail({ score }: { score: AiFeedbackScore }) {
    return (
        <div className="flex flex-col gap-2 rounded-lg ring-1 ring-secondary p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-secondary">Điểm AI đã tính</p>
                <p className="text-xs text-tertiary">
                    {score.isSnapshot ? "Chốt lúc ứng tuyển" : "Điểm hiện tại"} · Phiên bản {score.algorithmVersion}
                </p>
            </div>
            <p className="tabular text-sm text-primary">
                Phù hợp <span className="font-semibold">{score.fitScore}</span>/100
                {score.potentialScore !== null && <> · Tiềm năng <span className="font-semibold">{score.potentialScore}</span>/100</>}
            </p>
            <ul className="flex flex-col gap-1">
                {score.components.map((c) => (
                    <li key={c.key} className="flex items-center justify-between gap-3 text-sm">
                        <span className="text-secondary">{c.label} <span className="text-tertiary">(trọng số {c.weight}%)</span></span>
                        <span className="tabular font-medium text-primary">{c.score === null ? "Thiếu dữ liệu" : formatNumber(c.score, 0)}</span>
                    </li>
                ))}
            </ul>
            <SkillList label="Kỹ năng khớp" items={score.matchedSkills} />
            <SkillList label="Kỹ năng còn thiếu" items={score.missingSkills} />
            <SkillList label="Thiếu dữ liệu hồ sơ" items={score.missingData} />
        </div>
    );
}

function StatusBadge({ status }: { status: AiFeedbackRow["status"] }) {
    return status === "OPEN" ? (
        <BadgeWithIcon color="warning" size="sm" iconLeading={Clock}>Chưa xem</BadgeWithIcon>
    ) : (
        <BadgeWithIcon color="success" size="sm" iconLeading={CheckCircle}>Đã xem</BadgeWithIcon>
    );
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
        <li>
            {/* Bấm vào hàng để mở chi tiết ngay, không cần thao tác phụ */}
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="flex w-full cursor-pointer items-start justify-between gap-3 p-4 text-left transition duration-100 ease-linear hover:bg-primary_hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring"
            >
                <div className="flex min-w-0 flex-col gap-0.5">
                    <p className="text-sm font-semibold text-primary">
                        {item.challengeTitle}
                        {item.studentCode ? <span className="tabular font-normal text-tertiary"> · MSSV {item.studentCode}</span> : null}
                    </p>
                    <p className="text-xs text-tertiary">
                        {item.userName} ({ROLE_LABEL[item.userRole]}) · <span className="tabular">{formatDateTime(item.createdAt)}</span>
                    </p>
                    <p className="mt-1 line-clamp-1 max-w-3xl text-sm text-secondary">{item.message}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    <StatusBadge status={item.status} />
                    <ChevronRight className="size-4 text-fg-quaternary" aria-hidden="true" />
                </div>
            </button>

            <ModalOverlay isOpen={open} onOpenChange={(o) => !mutation.isLoading && setOpen(o)} isDismissable={!mutation.isLoading}>
                <Modal className="sm:max-w-lg">
                    <Dialog aria-label="Chi tiết phản hồi điểm chưa đúng">
                        <form
                            className="flex w-full flex-col gap-4 p-6"
                            onSubmit={(e) => {
                                e.preventDefault();
                                void review();
                            }}
                        >
                            <div className="flex items-start justify-between gap-3">
                                <h2 className="text-lg font-semibold text-primary">Chi tiết phản hồi</h2>
                                <StatusBadge status={item.status} />
                            </div>
                            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                                <dt className="text-tertiary">Bài toán</dt>
                                <dd className="font-medium">
                                    <Link href={`/school/reviews/${item.challengeId}`} className="text-brand-secondary hover:underline">{item.challengeTitle}</Link>
                                </dd>
                                {item.studentCode ? (
                                    <>
                                        <dt className="text-tertiary">MSSV</dt>
                                        <dd className="tabular text-primary">{item.studentCode}</dd>
                                    </>
                                ) : null}
                                <dt className="text-tertiary">Người gửi</dt>
                                <dd className="text-primary">{item.userName} ({ROLE_LABEL[item.userRole]})</dd>
                                <dt className="text-tertiary">Thời gian</dt>
                                <dd className="tabular text-primary">{formatDateTime(item.createdAt)}</dd>
                            </dl>
                            <div className="flex flex-col gap-1">
                                <p className="text-sm font-medium text-secondary">Nội dung phản hồi</p>
                                <p className="max-h-60 overflow-y-auto rounded-lg bg-secondary p-3 text-sm whitespace-pre-line text-primary">{item.message}</p>
                            </div>
                            {item.score && <ScoreDetail score={item.score} />}
                            {item.status === "OPEN" && (
                                <TextArea label="Ghi chú (không bắt buộc)" rows={2} value={note} onChange={setNote} placeholder="Ví dụ: Đã kiểm tra, điểm đúng theo trọng số hiện hành." />
                            )}
                            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                                <Button color="secondary" size="md" isDisabled={mutation.isLoading} onClick={() => setOpen(false)}>Đóng</Button>
                                {item.status === "OPEN" && (
                                    <Button type="submit" size="md" isLoading={mutation.isLoading}>Đánh dấu đã xem</Button>
                                )}
                            </div>
                        </form>
                    </Dialog>
                </Modal>
            </ModalOverlay>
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
