"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    Building02,
    Calendar,
    Check,
    Clock,
    LinkExternal01,
    MarkerPin01,
    RefreshCcw01,
} from "@untitledui/icons";
import { Tabs } from "@/components/application/tabs/tabs";
import { Button } from "@/components/base/buttons/button";
import { TextArea } from "@/components/base/textarea/textarea";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter } from "@/components/shared/form-section";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime } from "@/lib/datetime";
import type { InterviewStatus } from "@/modules/common/enums";

export interface StudentInterviewItem {
    id: string;
    applicationId: string;
    challengeId: string;
    challengeTitle: string;
    companyId: string;
    companyName: string;
    scheduledAt: string;
    durationMinutes: number;
    location: string;
    status: InterviewStatus;
    studentNote: string | null;
}

const ACTIVE_STATUSES: ReadonlySet<InterviewStatus> = new Set([
    "PROPOSED",
    "CONFIRMED",
    "RESCHEDULE_REQUESTED",
]);

function isHttpUrl(value: string): boolean {
    try {
        const u = new URL(value.trim());
        return u.protocol === "https:" || u.protocol === "http:";
    } catch {
        return false;
    }
}

export function StudentInterviewsView({
    items,
    serverNowIso,
}: {
    items: StudentInterviewItem[];
    serverNowIso: string;
}) {
    const router = useRouter();
    const toast = useToast();

    const nowMs = Date.parse(serverNowIso);
    const upcoming = items
        .filter((item) => ACTIVE_STATUSES.has(item.status) && Date.parse(item.scheduledAt) >= nowMs)
        .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
    const past = items
        .filter((item) => !ACTIVE_STATUSES.has(item.status) || Date.parse(item.scheduledAt) < nowMs)
        .sort((a, b) => Date.parse(b.scheduledAt) - Date.parse(a.scheduledAt));

    const [confirmingId, setConfirmingId] = useState<string | null>(null);
    const [rescheduleId, setRescheduleId] = useState<string | null>(null);
    const [rescheduleNote, setRescheduleNote] = useState("");
    const [noteError, setNoteError] = useState<string | null>(null);
    const [submittingReschedule, setSubmittingReschedule] = useState(false);

    const handleConfirm = async (id: string) => {
        setConfirmingId(id);
        try {
            await apiFetch(`/api/v1/interviews/${id}/respond`, {
                method: "POST",
                body: { action: "CONFIRM" },
            });
            toast.success("Đã xác nhận tham gia phỏng vấn.");
            if (rescheduleId === id) {
                setRescheduleId(null);
                setRescheduleNote("");
            }
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setConfirmingId(null);
        }
    };

    const handleRescheduleSubmit = async (e: FormEvent<HTMLFormElement>, id: string) => {
        e.preventDefault();
        const trimmed = rescheduleNote.trim();
        if (!trimmed) {
            setNoteError("Vui lòng ghi rõ lý do và khung giờ bạn có thể tham gia.");
            return;
        }
        if (trimmed.length > 1000) {
            setNoteError("Ghi chú không được vượt quá 1000 ký tự.");
            return;
        }
        setNoteError(null);
        setSubmittingReschedule(true);
        try {
            await apiFetch(`/api/v1/interviews/${id}/respond`, {
                method: "POST",
                body: { action: "REQUEST_RESCHEDULE", note: trimmed },
            });
            toast.success("Đã gửi yêu cầu đổi giờ phỏng vấn cho doanh nghiệp.");
            setRescheduleId(null);
            setRescheduleNote("");
            router.refresh();
        } catch (err) {
            setNoteError(describeError(err));
        } finally {
            setSubmittingReschedule(false);
        }
    };

    const renderList = (list: StudentInterviewItem[], isUpcoming: boolean) => {
        if (list.length === 0) {
            return (
                <div className="rounded-xl bg-primary ring-1 ring-secondary">
                    <EmptyState
                        icon={Calendar}
                        title={isUpcoming ? "Không có lịch phỏng vấn sắp tới" : "Chưa có lịch phỏng vấn đã qua"}
                        description={
                            isUpcoming
                                ? "Khi doanh nghiệp mời bạn phỏng vấn sau vòng chấm bài, lịch hẹn sẽ hiển thị tại đây."
                                : "Các buổi phỏng vấn đã hoàn tất, đã hủy hoặc đã qua thời gian sẽ được lưu tại đây."
                        }
                        action={
                            isUpcoming ? (
                                <Button href="/student/applications" color="secondary" size="sm">
                                    Xem đơn ứng tuyển
                                </Button>
                            ) : undefined
                        }
                    />
                </div>
            );
        }

        return (
            <ul className="flex flex-col gap-4">
                {list.map((item) => {
                    const isLink = isHttpUrl(item.location);
                    const isEditingReschedule = rescheduleId === item.id;
                    return (
                        <li
                            key={item.id}
                            className="flex flex-col gap-4 rounded-xl bg-primary p-5 ring-1 ring-secondary"
                        >
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                <div className="flex min-w-0 flex-col gap-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Link
                                            href={`/student/applications/${item.applicationId}`}
                                            className="text-md font-semibold text-brand-secondary hover:underline"
                                        >
                                            {item.challengeTitle}
                                        </Link>
                                        <StatusBadge kind="interview" status={item.status} size="sm" />
                                    </div>
                                    <p className="flex items-center gap-1.5 text-sm text-secondary">
                                        <Building02 className="size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                        {item.companyName}
                                    </p>
                                </div>

                                {item.status === "PROPOSED" && (
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Button
                                            color="primary"
                                            size="sm"
                                            iconLeading={Check}
                                            isLoading={confirmingId === item.id}
                                            isDisabled={submittingReschedule}
                                            onClick={() => handleConfirm(item.id)}
                                        >
                                            Xác nhận
                                        </Button>
                                        <Button
                                            color="secondary"
                                            size="sm"
                                            iconLeading={RefreshCcw01}
                                            isDisabled={confirmingId === item.id}
                                            onClick={() => {
                                                setNoteError(null);
                                                setRescheduleNote("");
                                                setRescheduleId(isEditingReschedule ? null : item.id);
                                            }}
                                        >
                                            {isEditingReschedule ? "Đóng" : "Xin đổi giờ"}
                                        </Button>
                                    </div>
                                )}
                            </div>

                            <dl className="grid grid-cols-1 gap-3 border-t border-secondary pt-3 text-sm sm:grid-cols-3">
                                <div className="flex items-start gap-2">
                                    <Calendar className="mt-0.5 size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                    <div>
                                        <dt className="text-xs text-tertiary">Thời gian</dt>
                                        <dd className="tabular font-medium text-primary">
                                            {formatDateTime(item.scheduledAt)}
                                        </dd>
                                    </div>
                                </div>
                                <div className="flex items-start gap-2">
                                    <Clock className="mt-0.5 size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                    <div>
                                        <dt className="text-xs text-tertiary">Thời lượng</dt>
                                        <dd className="tabular font-medium text-primary">
                                            {item.durationMinutes} phút
                                        </dd>
                                    </div>
                                </div>
                                <div className="flex items-start gap-2">
                                    <MarkerPin01 className="mt-0.5 size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                    <div className="min-w-0">
                                        <dt className="text-xs text-tertiary">Địa điểm / Liên kết</dt>
                                        <dd className="truncate font-medium text-primary">
                                            {isLink ? (
                                                <a
                                                    href={item.location}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 text-brand-secondary hover:underline"
                                                >
                                                    Mở phòng họp trực tuyến
                                                    <LinkExternal01 className="size-3.5 shrink-0" aria-hidden="true" />
                                                </a>
                                            ) : (
                                                item.location
                                            )}
                                        </dd>
                                    </div>
                                </div>
                            </dl>

                            {item.studentNote && (
                                <div className="rounded-lg bg-secondary px-3.5 py-2.5 text-sm text-secondary">
                                    <span className="font-medium text-primary">Ghi chú của bạn: </span>
                                    {item.studentNote}
                                </div>
                            )}

                            {isEditingReschedule && (
                                <form
                                    onSubmit={(e) => handleRescheduleSubmit(e, item.id)}
                                    noValidate
                                    className="flex flex-col gap-3 rounded-lg bg-secondary/70 p-4 ring-1 ring-secondary"
                                >
                                    <TextArea
                                        label="Ghi chú xin đổi giờ"
                                        placeholder="Nêu lý do và đề xuất 2-3 khung giờ bạn rảnh..."
                                        rows={3}
                                        value={rescheduleNote}
                                        onChange={setRescheduleNote}
                                        isInvalid={Boolean(noteError)}
                                    />
                                    <div className="flex items-center justify-between gap-2">
                                        <FieldError message={noteError} />
                                        <CharCounter value={rescheduleNote} max={1000} className="ml-auto" />
                                    </div>
                                    <div className="flex justify-end gap-2">
                                        <Button
                                            color="secondary"
                                            size="sm"
                                            isDisabled={submittingReschedule}
                                            onClick={() => setRescheduleId(null)}
                                        >
                                            Hủy
                                        </Button>
                                        <Button
                                            type="submit"
                                            color="primary"
                                            size="sm"
                                            isLoading={submittingReschedule}
                                        >
                                            Gửi đề nghị đổi giờ
                                        </Button>
                                    </div>
                                </form>
                            )}
                        </li>
                    );
                })}
            </ul>
        );
    };

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Lịch phỏng vấn"
                description="Xem lịch phỏng vấn từ doanh nghiệp, xác nhận tham gia hoặc đề nghị đổi sang khung giờ phù hợp."
            />

            <Tabs defaultSelectedKey="upcoming">
                <Tabs.List type="underline" size="sm" className="mb-5">
                    <Tabs.Item id="upcoming" label="Sắp tới" badge={upcoming.length} />
                    <Tabs.Item id="past" label="Đã qua" badge={past.length} />
                </Tabs.List>

                <Tabs.Panel id="upcoming">{renderList(upcoming, true)}</Tabs.Panel>
                <Tabs.Panel id="past">{renderList(past, false)}</Tabs.Panel>
            </Tabs>
        </div>
    );
}
