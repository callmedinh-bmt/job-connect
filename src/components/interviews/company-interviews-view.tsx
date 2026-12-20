"use client";

import { useCallback, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
    AlertTriangle,
    Calendar,
    CalendarPlus01,
    CheckCircle,
    Clock,
    LinkExternal01,
    List,
    MarkerPin01,
    RefreshCcw01,
    XCircle,
} from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { TextArea } from "@/components/base/textarea/textarea";
import { ChallengeSubnav } from "@/components/grading/challenge-subnav";
import { isSafeHttpsUrl, type ChallengeNavContext } from "@/components/grading/types";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter } from "@/components/shared/form-section";
import { PageHeader } from "@/components/shared/page-header";
import { TableSkeleton } from "@/components/shared/skeletons";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDate, formatDateTime, formatNumber } from "@/lib/datetime";
import type { InterviewStatus } from "@/modules/common/enums";
import type { CompanyInterviewItem, InterviewEligibleCandidate } from "./types";

const ACTIVE_STATUSES: ReadonlySet<InterviewStatus> = new Set([
    "PROPOSED",
    "CONFIRMED",
    "RESCHEDULE_REQUESTED",
]);

const DURATION_PRESETS = [30, 45, 60, 90] as const;

type ViewMode = "grouped" | "list";
type ScopeFilter = "all" | "upcoming";
type StatusFilter = "ALL" | InterviewStatus;

interface CompanyInterviewsViewProps {
    challenge: ChallengeNavContext;
    initialItems: CompanyInterviewItem[];
    eligibleCandidates: InterviewEligibleCandidate[];
    initialApplicationId?: string;
    canWrite: boolean;
}

/** Chuyển Date/ISO thành chuỗi cho <input type="datetime-local"> theo giờ địa phương. */
function toDateTimeLocalValue(iso?: string | null): string {
    const d = iso ? new Date(iso) : new Date(Date.now() + 24 * 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Định dạng giờ ngắn HH:mm theo múi giờ Asia/Ho_Chi_Minh. */
const timeOnlyFmt = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
});

function formatTimeOnly(iso: string): string {
    return timeOnlyFmt.format(new Date(iso));
}

function getDateGroupKey(iso: string): string {
    return formatDate(iso);
}

export function CompanyInterviewsView({
    challenge,
    initialItems,
    eligibleCandidates,
    initialApplicationId,
    canWrite,
}: CompanyInterviewsViewProps) {
    const router = useRouter();
    const toast = useToast();

    const [items, setItems] = useState<CompanyInterviewItem[]>(initialItems);
    const [loadingList, setLoadingList] = useState(false);
    const [listError, setListError] = useState<string | null>(null);

    const [scope, setScope] = useState<ScopeFilter>("all");
    const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
    const [viewMode, setViewMode] = useState<ViewMode>("grouped");

    // Form tạo lịch mới
    const preselectedEligible = initialApplicationId
        ? eligibleCandidates.some((c) => c.applicationId === initialApplicationId)
        : false;
    const [showCreateForm, setShowCreateForm] = useState(Boolean(preselectedEligible && canWrite));
    const [createAppId, setCreateAppId] = useState(
        preselectedEligible
            ? initialApplicationId!
            : (eligibleCandidates[0]?.applicationId ?? ""),
    );
    const [createScheduledAt, setCreateScheduledAt] = useState(() => toDateTimeLocalValue());
    const [createDuration, setCreateDuration] = useState("45");
    const [createLocation, setCreateLocation] = useState("");
    const [createError, setCreateError] = useState<string | null>(null);
    const [creating, setCreating] = useState(false);

    // Form đổi giờ (inline trên từng thẻ lịch)
    const [rescheduleTargetId, setRescheduleTargetId] = useState<string | null>(null);
    const [rescheduleTime, setRescheduleTime] = useState("");
    const [rescheduleDuration, setRescheduleDuration] = useState("45");
    const [rescheduleLocation, setRescheduleLocation] = useState("");
    const [rescheduleError, setRescheduleError] = useState<string | null>(null);
    const [rescheduling, setRescheduling] = useState(false);

    // Form hủy lịch (inline trên từng thẻ lịch)
    const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
    const [cancelReason, setCancelReason] = useState("");
    const [cancelError, setCancelError] = useState<string | null>(null);
    const [cancelling, setCancelling] = useState(false);

    // Xác nhận đánh dấu xong
    const [doneTarget, setDoneTarget] = useState<CompanyInterviewItem | null>(null);

    const fetchInterviews = useCallback(
        async (nextScope: ScopeFilter) => {
            setLoadingList(true);
            setListError(null);
            try {
                const params = new URLSearchParams({
                    challengeId: challenge.id,
                    upcomingOnly: nextScope === "upcoming" ? "true" : "false",
                });
                const data = await apiFetch<CompanyInterviewItem[]>(`/api/v1/interviews?${params.toString()}`);
                setItems(data);
            } catch (err) {
                setListError(describeError(err));
            } finally {
                setLoadingList(false);
            }
        },
        [challenge.id],
    );

    const handleScopeChange = (nextScope: ScopeFilter) => {
        setScope(nextScope);
        void fetchInterviews(nextScope);
    };

    const filteredItems = useMemo(() => {
        const list =
            statusFilter === "ALL" ? items : items.filter((item) => item.status === statusFilter);
        return [...list].sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
    }, [items, statusFilter]);

    const groupedByDate = useMemo(() => {
        const map = new Map<string, CompanyInterviewItem[]>();
        for (const item of filteredItems) {
            const key = getDateGroupKey(item.scheduledAt);
            const group = map.get(key);
            if (group) group.push(item);
            else map.set(key, [item]);
        }
        return [...map.entries()];
    }, [filteredItems]);

    const stats = useMemo(() => {
        const total = items.length;
        const confirmed = items.filter((i) => i.status === "CONFIRMED").length;
        const rescheduleReq = items.filter((i) => i.status === "RESCHEDULE_REQUESTED").length;
        const done = items.filter((i) => i.status === "DONE").length;
        return { total, confirmed, rescheduleReq, done };
    }, [items]);

    const handleCreateSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (!createAppId) {
            setCreateError("Vui lòng chọn ứng viên.");
            return;
        }
        const parsedDate = new Date(createScheduledAt);
        if (!createScheduledAt || Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now()) {
            setCreateError("Thời gian phỏng vấn phải hợp lệ và nằm ở tương lai.");
            return;
        }
        const duration = Number(createDuration);
        if (!Number.isInteger(duration) || duration < 5 || duration > 480) {
            setCreateError("Thời lượng phải là số nguyên từ 5 đến 480 phút.");
            return;
        }
        if (!createLocation.trim()) {
            setCreateError("Vui lòng nhập địa điểm hoặc liên kết phỏng vấn.");
            return;
        }

        setCreateError(null);
        setCreating(true);
        try {
            await apiFetch("/api/v1/interviews", {
                method: "POST",
                body: {
                    applicationId: createAppId,
                    scheduledAt: parsedDate.toISOString(),
                    durationMinutes: duration,
                    location: createLocation.trim(),
                },
            });
            toast.success("Đã tạo lịch phỏng vấn và gửi thông báo tới ứng viên.");
            setShowCreateForm(false);
            setCreateLocation("");
            await fetchInterviews(scope);
            router.refresh();
        } catch (err) {
            setCreateError(describeError(err));
        } finally {
            setCreating(false);
        }
    };

    const openReschedule = (item: CompanyInterviewItem) => {
        setCancelTargetId(null);
        setRescheduleTargetId(item.id);
        setRescheduleTime(toDateTimeLocalValue(item.scheduledAt));
        setRescheduleDuration(String(item.durationMinutes));
        setRescheduleLocation(item.location);
        setRescheduleError(null);
    };

    const handleRescheduleSubmit = async (e: FormEvent, interviewId: string) => {
        e.preventDefault();
        const parsedDate = new Date(rescheduleTime);
        if (!rescheduleTime || Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now()) {
            setRescheduleError("Thời gian mới phải hợp lệ và nằm ở tương lai.");
            return;
        }
        const duration = Number(rescheduleDuration);
        if (!Number.isInteger(duration) || duration < 5 || duration > 480) {
            setRescheduleError("Thời lượng phải từ 5 đến 480 phút.");
            return;
        }
        if (!rescheduleLocation.trim()) {
            setRescheduleError("Địa điểm / liên kết không được để trống.");
            return;
        }

        setRescheduleError(null);
        setRescheduling(true);
        try {
            await apiFetch(`/api/v1/interviews/${interviewId}/reschedule`, {
                method: "PATCH",
                body: {
                    scheduledAt: parsedDate.toISOString(),
                    durationMinutes: duration,
                    location: rescheduleLocation.trim(),
                },
            });
            toast.success("Đã cập nhật lịch phỏng vấn và gửi thông báo để ứng viên xác nhận lại.");
            setRescheduleTargetId(null);
            await fetchInterviews(scope);
            router.refresh();
        } catch (err) {
            setRescheduleError(describeError(err));
        } finally {
            setRescheduling(false);
        }
    };

    const openCancel = (item: CompanyInterviewItem) => {
        setRescheduleTargetId(null);
        setCancelTargetId(item.id);
        setCancelReason("");
        setCancelError(null);
    };

    const handleCancelSubmit = async (e: FormEvent, interviewId: string) => {
        e.preventDefault();
        setCancelError(null);
        setCancelling(true);
        try {
            await apiFetch(`/api/v1/interviews/${interviewId}/cancel`, {
                method: "POST",
                body: { reason: cancelReason.trim() || undefined },
            });
            toast.success("Đã hủy lịch phỏng vấn.");
            setCancelTargetId(null);
            setCancelReason("");
            await fetchInterviews(scope);
            router.refresh();
        } catch (err) {
            setCancelError(describeError(err));
        } finally {
            setCancelling(false);
        }
    };

    const handleConfirmDone = async () => {
        if (!doneTarget) return;
        await apiFetch(`/api/v1/interviews/${doneTarget.id}/done`, {
            method: "POST",
        });
        toast.success(`Đã đánh dấu hoàn tất phỏng vấn với ${doneTarget.studentName}.`);
        setDoneTarget(null);
        await fetchInterviews(scope);
        router.refresh();
    };

    const renderInterviewCard = (item: CompanyInterviewItem) => {
        const isActive = ACTIVE_STATUSES.has(item.status);
        const isReschedulingThis = rescheduleTargetId === item.id;
        const isCancellingThis = cancelTargetId === item.id;
        const locationIsHttps = isSafeHttpsUrl(item.location);

        return (
            <article
                key={item.id}
                className={`flex flex-col gap-3 rounded-xl border p-4 ${
                    item.status === "RESCHEDULE_REQUESTED"
                        ? "border-warning bg-primary"
                        : "border-secondary bg-primary"
                }`}
            >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-primary">{item.studentName}</h3>
                            {item.studentCode && (
                                <span className="text-xs text-tertiary">{item.studentCode}</span>
                            )}
                            <StatusBadge kind="interview" status={item.status} size="sm" />
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-secondary">
                            <span className="tabular inline-flex items-center gap-1.5">
                                <Clock className="size-3.5 text-fg-quaternary" aria-hidden="true" />
                                {formatDateTime(item.scheduledAt)} ({item.durationMinutes} phút)
                            </span>
                            <span className="inline-flex min-w-0 items-center gap-1.5">
                                <MarkerPin01 className="size-3.5 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                {locationIsHttps ? (
                                    <a
                                        href={item.location}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 truncate font-medium text-brand-secondary hover:underline"
                                    >
                                        {item.location}
                                        <LinkExternal01 className="size-3 shrink-0" aria-hidden="true" />
                                    </a>
                                ) : (
                                    <span className="truncate">{item.location}</span>
                                )}
                            </span>
                        </div>
                    </div>

                    {canWrite && isActive && (
                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                color="secondary"
                                size="sm"
                                iconLeading={RefreshCcw01}
                                onClick={() => openReschedule(item)}
                            >
                                Đổi giờ
                            </Button>
                            <Button
                                color="secondary"
                                size="sm"
                                iconLeading={CheckCircle}
                                onClick={() => setDoneTarget(item)}
                            >
                                Đánh dấu xong
                            </Button>
                            <Button
                                color="tertiary-destructive"
                                size="sm"
                                iconLeading={XCircle}
                                onClick={() => openCancel(item)}
                            >
                                Hủy
                            </Button>
                        </div>
                    )}
                </div>

                {/* Trạng thái phản hồi của sinh viên */}
                {item.status === "RESCHEDULE_REQUESTED" && (
                    <div
                        role="status"
                        className="flex items-start gap-2.5 rounded-lg border border-warning bg-secondary px-3.5 py-2.5 text-sm"
                    >
                        <AlertTriangle
                            className="mt-0.5 size-4 shrink-0 text-fg-warning-primary"
                            aria-hidden="true"
                        />
                        <div className="flex flex-col gap-0.5">
                            <p className="font-semibold text-primary">Ứng viên xin đổi lịch phỏng vấn</p>
                            <p className="text-secondary">
                                {item.studentNote
                                    ? `Ghi chú của sinh viên: “${item.studentNote}”`
                                    : "Sinh viên không để lại ghi chú cụ thể."}
                            </p>
                        </div>
                    </div>
                )}

                {item.status === "CONFIRMED" && item.studentNote && (
                    <div className="flex items-start gap-2 rounded-lg bg-secondary px-3.5 py-2 text-xs text-secondary">
                        <CheckCircle className="mt-0.5 size-4 shrink-0 text-fg-success-secondary" aria-hidden="true" />
                        <span>Ghi chú xác nhận của sinh viên: {item.studentNote}</span>
                    </div>
                )}

                {/* Form đổi giờ inline */}
                {isReschedulingThis && (
                    <form
                        onSubmit={(e) => void handleRescheduleSubmit(e, item.id)}
                        className="flex flex-col gap-3 rounded-lg border border-secondary bg-secondary p-4"
                    >
                        <p className="text-sm font-semibold text-primary">Đổi thời gian / địa điểm phỏng vấn</p>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div className="flex flex-col gap-1">
                                <label
                                    htmlFor={`reschedule-time-${item.id}`}
                                    className="text-xs font-medium text-secondary"
                                >
                                    Thời gian mới
                                </label>
                                <input
                                    id={`reschedule-time-${item.id}`}
                                    type="datetime-local"
                                    required
                                    value={rescheduleTime}
                                    onChange={(e) => setRescheduleTime(e.target.value)}
                                    className="rounded-lg bg-primary px-3 py-2 text-sm text-primary ring-1 ring-primary ring-inset outline-hidden focus-visible:ring-2 focus-visible:ring-brand"
                                />
                            </div>
                            <div className="flex flex-col gap-1">
                                <label
                                    htmlFor={`reschedule-dur-${item.id}`}
                                    className="text-xs font-medium text-secondary"
                                >
                                    Thời lượng (phút)
                                </label>
                                <input
                                    id={`reschedule-dur-${item.id}`}
                                    type="number"
                                    min={5}
                                    max={480}
                                    required
                                    value={rescheduleDuration}
                                    onChange={(e) => setRescheduleDuration(e.target.value)}
                                    className="tabular rounded-lg bg-primary px-3 py-2 text-sm text-primary ring-1 ring-primary ring-inset outline-hidden focus-visible:ring-2 focus-visible:ring-brand"
                                />
                            </div>
                            <Input
                                label="Địa điểm hoặc liên kết"
                                value={rescheduleLocation}
                                onChange={setRescheduleLocation}
                                placeholder="https://meet.google.com/... hoặc địa chỉ văn phòng"
                            />
                        </div>
                        <FieldError message={rescheduleError} />
                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                color="secondary"
                                size="sm"
                                onClick={() => setRescheduleTargetId(null)}
                            >
                                Đóng
                            </Button>
                            <Button type="submit" color="primary" size="sm" isLoading={rescheduling}>
                                Lưu lịch mới
                            </Button>
                        </div>
                    </form>
                )}

                {/* Form hủy lịch inline */}
                {isCancellingThis && (
                    <form
                        onSubmit={(e) => void handleCancelSubmit(e, item.id)}
                        className="flex flex-col gap-3 rounded-lg border border-error bg-error-primary/30 p-4"
                    >
                        <p className="text-sm font-semibold text-error-primary">Hủy lịch phỏng vấn này</p>
                        <TextArea
                            label="Lý do hủy (gửi tới sinh viên)"
                            placeholder="Ví dụ: Thay đổi kế hoạch tuyển dụng hoặc cần sắp xếp lại hội đồng phỏng vấn..."
                            rows={2}
                            value={cancelReason}
                            onChange={setCancelReason}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <CharCounter value={cancelReason} max={1000} />
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    color="secondary"
                                    size="sm"
                                    onClick={() => setCancelTargetId(null)}
                                >
                                    Giữ lịch
                                </Button>
                                <Button
                                    type="submit"
                                    color="primary-destructive"
                                    size="sm"
                                    iconLeading={XCircle}
                                    isLoading={cancelling}
                                >
                                    Xác nhận hủy
                                </Button>
                            </div>
                        </div>
                        <FieldError message={cancelError} />
                    </form>
                )}
            </article>
        );
    };

    return (
        <div className="flex flex-col gap-6">
            <ChallengeSubnav challenge={challenge} active="interviews" />

            <PageHeader
                title="Lịch phỏng vấn"
                description="Tạo lịch phỏng vấn, theo dõi phản hồi xác nhận hoặc đề nghị đổi giờ của sinh viên."
                actions={
                    canWrite && (
                        <Button
                            color={showCreateForm ? "secondary" : "primary"}
                            size="md"
                            iconLeading={CalendarPlus01}
                            onClick={() => setShowCreateForm((v) => !v)}
                        >
                            {showCreateForm ? "Đóng form tạo lịch" : "Tạo lịch phỏng vấn"}
                        </Button>
                    )
                }
            />

            {/* Thống kê nhanh */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Tổng lịch phỏng vấn" value={stats.total} icon={Calendar} />
                <StatCard label="Đã xác nhận" value={stats.confirmed} icon={CheckCircle} />
                <StatCard
                    label="Xin đổi giờ"
                    value={stats.rescheduleReq}
                    icon={AlertTriangle}
                    hint={stats.rescheduleReq > 0 ? "Cần sắp xếp lại thời gian" : "Không có yêu cầu đổi giờ"}
                />
                <StatCard label="Đã phỏng vấn xong" value={stats.done} icon={Clock} />
            </div>

            {/* Form tạo lịch phỏng vấn (inline) */}
            {canWrite && showCreateForm && (
                <form
                    onSubmit={(e) => void handleCreateSubmit(e)}
                    className="flex flex-col gap-4 rounded-xl border border-secondary bg-primary p-5"
                >
                    <div className="flex flex-col gap-1">
                        <h2 className="text-md font-semibold text-primary">Tạo lịch phỏng vấn mới</h2>
                        <p className="text-sm text-tertiary">
                            Chỉ hiển thị ứng viên đã được chấm điểm và chưa có lịch phỏng vấn đang hoạt động.
                        </p>
                    </div>

                    {eligibleCandidates.length === 0 ? (
                        <p className="rounded-lg bg-secondary p-3.5 text-sm text-secondary">
                            Hiện không còn ứng viên nào đủ điều kiện tạo lịch phỏng vấn mới (các ứng viên đã chấm đều đã có lịch hoặc chưa hoàn tất chấm điểm).
                        </p>
                    ) : (
                        <>
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <NativeSelect
                                    label="Ứng viên"
                                    value={createAppId}
                                    onChange={(e) => setCreateAppId(e.target.value)}
                                    options={eligibleCandidates.map((c) => ({
                                        value: c.applicationId,
                                        label: `${c.studentName}${c.studentCode ? ` (${c.studentCode})` : ""}${c.totalScore !== null ? ` — ${formatNumber(c.totalScore, 2)} điểm` : ""}`,
                                    }))}
                                />

                                <div className="flex flex-col gap-1.5">
                                    <label
                                        htmlFor="create-interview-time"
                                        className="text-sm font-medium text-secondary"
                                    >
                                        Thời gian phỏng vấn
                                    </label>
                                    <input
                                        id="create-interview-time"
                                        type="datetime-local"
                                        required
                                        value={createScheduledAt}
                                        onChange={(e) => setCreateScheduledAt(e.target.value)}
                                        className="rounded-lg bg-primary px-3 py-2 text-sm text-primary shadow-xs ring-1 ring-primary ring-inset outline-hidden focus-visible:ring-2 focus-visible:ring-brand"
                                    />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <label
                                        htmlFor="create-interview-duration"
                                        className="text-sm font-medium text-secondary"
                                    >
                                        Thời lượng (phút)
                                    </label>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <input
                                            id="create-interview-duration"
                                            type="number"
                                            min={5}
                                            max={480}
                                            required
                                            value={createDuration}
                                            onChange={(e) => setCreateDuration(e.target.value)}
                                            className="tabular w-24 rounded-lg bg-primary px-3 py-2 text-sm text-primary shadow-xs ring-1 ring-primary ring-inset outline-hidden focus-visible:ring-2 focus-visible:ring-brand"
                                        />
                                        {DURATION_PRESETS.map((mins) => (
                                            <button
                                                key={mins}
                                                type="button"
                                                onClick={() => setCreateDuration(String(mins))}
                                                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                                                    createDuration === String(mins)
                                                        ? "bg-brand-primary_alt text-brand-secondary ring-1 ring-brand"
                                                        : "bg-secondary text-secondary hover:bg-tertiary"
                                                }`}
                                            >
                                                {mins} phút
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <Input
                                    label="Địa điểm hoặc liên kết họp"
                                    placeholder="https://meet.google.com/... hoặc Phòng họp tầng 5"
                                    value={createLocation}
                                    onChange={setCreateLocation}
                                    isRequired
                                />
                            </div>

                            <FieldError message={createError} />

                            <div className="flex justify-end gap-2">
                                <Button
                                    type="button"
                                    color="secondary"
                                    size="sm"
                                    onClick={() => {
                                        setShowCreateForm(false);
                                        setCreateError(null);
                                    }}
                                >
                                    Hủy
                                </Button>
                                <Button
                                    type="submit"
                                    color="primary"
                                    size="sm"
                                    iconLeading={CalendarPlus01}
                                    isLoading={creating}
                                >
                                    Gửi lời mời phỏng vấn
                                </Button>
                            </div>
                        </>
                    )}
                </form>
            )}

            {/* Thanh điều khiển lọc & kiểu xem */}
            <div className="flex flex-col gap-3 rounded-xl border border-secondary bg-primary p-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-lg bg-secondary p-1" role="group" aria-label="Phạm vi thời gian">
                        <button
                            type="button"
                            onClick={() => handleScopeChange("all")}
                            aria-pressed={scope === "all"}
                            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                                scope === "all"
                                    ? "bg-primary text-primary shadow-xs"
                                    : "text-tertiary hover:text-primary"
                            }`}
                        >
                            Tất cả lịch
                        </button>
                        <button
                            type="button"
                            onClick={() => handleScopeChange("upcoming")}
                            aria-pressed={scope === "upcoming"}
                            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                                scope === "upcoming"
                                    ? "bg-primary text-primary shadow-xs"
                                    : "text-tertiary hover:text-primary"
                            }`}
                        >
                            Sắp tới
                        </button>
                    </div>

                    <div className="w-48">
                        <NativeSelect
                            aria-label="Lọc theo trạng thái phỏng vấn"
                            size="sm"
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                            options={[
                                { value: "ALL", label: "Mọi trạng thái" },
                                { value: "PROPOSED", label: "Chờ xác nhận" },
                                { value: "CONFIRMED", label: "Đã xác nhận" },
                                { value: "RESCHEDULE_REQUESTED", label: "Xin đổi giờ" },
                                { value: "DONE", label: "Đã phỏng vấn" },
                                { value: "CANCELLED", label: "Đã hủy" },
                            ]}
                        />
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-lg bg-secondary p-1" role="group" aria-label="Chế độ hiển thị">
                        <button
                            type="button"
                            onClick={() => setViewMode("grouped")}
                            aria-pressed={viewMode === "grouped"}
                            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                                viewMode === "grouped"
                                    ? "bg-primary text-primary shadow-xs"
                                    : "text-tertiary hover:text-primary"
                            }`}
                        >
                            <Calendar className="size-3.5" aria-hidden="true" />
                            Nhóm theo ngày
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode("list")}
                            aria-pressed={viewMode === "list"}
                            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                                viewMode === "list"
                                    ? "bg-primary text-primary shadow-xs"
                                    : "text-tertiary hover:text-primary"
                            }`}
                        >
                            <List className="size-3.5" aria-hidden="true" />
                            Danh sách
                        </button>
                    </div>
                    <Button
                        color="secondary"
                        size="sm"
                        iconLeading={RefreshCcw01}
                        isLoading={loadingList}
                        onClick={() => void fetchInterviews(scope)}
                    >
                        Làm mới
                    </Button>
                </div>
            </div>

            {/* Nội dung lịch phỏng vấn */}
            {loadingList ? (
                <TableSkeleton rows={4} columns={4} />
            ) : listError ? (
                <section className="rounded-xl border border-secondary bg-primary">
                    <ErrorState
                        title="Không tải được danh sách phỏng vấn"
                        message={listError}
                        onRetry={() => void fetchInterviews(scope)}
                    />
                </section>
            ) : filteredItems.length === 0 ? (
                <section className="rounded-xl border border-secondary bg-primary">
                    <EmptyState
                        icon={Calendar}
                        title="Chưa có lịch phỏng vấn nào"
                        description={
                            statusFilter !== "ALL" || scope === "upcoming"
                                ? "Không tìm thấy lịch phỏng vấn phù hợp bộ lọc hiện tại."
                                : "Bạn có thể tạo lịch phỏng vấn cho các ứng viên đã hoàn tất chấm điểm."
                        }
                        action={
                            statusFilter !== "ALL" || scope === "upcoming" ? (
                                <Button
                                    color="secondary"
                                    size="sm"
                                    onClick={() => {
                                        setStatusFilter("ALL");
                                        if (scope !== "all") handleScopeChange("all");
                                    }}
                                >
                                    Xem tất cả lịch
                                </Button>
                            ) : canWrite && eligibleCandidates.length > 0 ? (
                                <Button
                                    color="primary"
                                    size="sm"
                                    iconLeading={CalendarPlus01}
                                    onClick={() => setShowCreateForm(true)}
                                >
                                    Tạo lịch phỏng vấn đầu tiên
                                </Button>
                            ) : (
                                <Button
                                    color="secondary"
                                    size="sm"
                                    href={`/company/challenges/${challenge.id}/ranking`}
                                >
                                    Đi tới bảng xếp hạng
                                </Button>
                            )
                        }
                    />
                </section>
            ) : viewMode === "grouped" ? (
                <div className="flex flex-col gap-6">
                    {groupedByDate.map(([dateLabel, dayItems]) => (
                        <section key={dateLabel} className="flex flex-col gap-3">
                            <div className="flex items-center gap-2 border-b border-secondary pb-2">
                                <Calendar className="size-4 text-fg-brand-primary" aria-hidden="true" />
                                <h2 className="tabular text-sm font-semibold text-primary">Ngày {dateLabel}</h2>
                                <span className="text-xs text-tertiary">({dayItems.length} lịch)</span>
                            </div>
                            <div className="flex flex-col gap-3">
                                {dayItems.map((item) => renderInterviewCard(item))}
                            </div>
                        </section>
                    ))}
                </div>
            ) : (
                <section className="rounded-xl border border-secondary bg-primary">
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                            <thead>
                                <tr className="border-b border-secondary text-xs font-semibold text-tertiary">
                                    <th className="py-3 pl-4 pr-3">Thời gian</th>
                                    <th className="py-3 px-3">Ứng viên</th>
                                    <th className="py-3 px-3">Địa điểm / Liên kết</th>
                                    <th className="py-3 px-3">Trạng thái & Phản hồi</th>
                                    <th className="py-3 pl-3 pr-4 text-right">Thao tác</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-secondary">
                                {filteredItems.map((item) => {
                                    const isActive = ACTIVE_STATUSES.has(item.status);
                                    const locationIsHttps = isSafeHttpsUrl(item.location);

                                    return (
                                        <tr key={item.id} className="transition hover:bg-secondary/50">
                                            <td className="tabular py-3.5 pl-4 pr-3 align-top">
                                                <p className="font-semibold text-primary">
                                                    {formatDate(item.scheduledAt)} · {formatTimeOnly(item.scheduledAt)}
                                                </p>
                                                <p className="text-xs text-tertiary">{item.durationMinutes} phút</p>
                                            </td>
                                            <td className="py-3.5 px-3 align-top">
                                                <p className="font-semibold text-primary">{item.studentName}</p>
                                                {item.studentCode && (
                                                    <p className="text-xs text-tertiary">{item.studentCode}</p>
                                                )}
                                            </td>
                                            <td className="py-3.5 px-3 align-top max-w-xs">
                                                {locationIsHttps ? (
                                                    <a
                                                        href={item.location}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex items-center gap-1 break-all text-xs font-medium text-brand-secondary hover:underline"
                                                    >
                                                        {item.location}
                                                        <LinkExternal01 className="size-3 shrink-0" aria-hidden="true" />
                                                    </a>
                                                ) : (
                                                    <span className="text-xs text-secondary">{item.location}</span>
                                                )}
                                            </td>
                                            <td className="py-3.5 px-3 align-top">
                                                <div className="flex flex-col items-start gap-1">
                                                    <StatusBadge kind="interview" status={item.status} size="sm" />
                                                    {item.studentNote && (
                                                        <p className="text-xs text-secondary">
                                                            Ghi chú SV: “{item.studentNote}”
                                                        </p>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="py-3.5 pl-3 pr-4 text-right align-top">
                                                {canWrite && isActive ? (
                                                    <div className="flex flex-wrap justify-end gap-1.5">
                                                        <Button
                                                            color="secondary"
                                                            size="sm"
                                                            onClick={() => {
                                                                setViewMode("grouped");
                                                                openReschedule(item);
                                                            }}
                                                        >
                                                            Đổi giờ
                                                        </Button>
                                                        <Button
                                                            color="secondary"
                                                            size="sm"
                                                            onClick={() => setDoneTarget(item)}
                                                        >
                                                            Xong
                                                        </Button>
                                                        <Button
                                                            color="tertiary-destructive"
                                                            size="sm"
                                                            onClick={() => {
                                                                setViewMode("grouped");
                                                                openCancel(item);
                                                            }}
                                                        >
                                                            Hủy
                                                        </Button>
                                                    </div>
                                                ) : (
                                                    <span className="text-xs text-quaternary">—</span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            <ConfirmDialog
                isOpen={Boolean(doneTarget)}
                onOpenChange={(open) => {
                    if (!open) setDoneTarget(null);
                }}
                title="Đánh dấu hoàn tất phỏng vấn?"
                description={
                    doneTarget ? (
                        <p>
                            Xác nhận buổi phỏng vấn với <strong>{doneTarget.studentName}</strong> lúc{" "}
                            <span className="tabular">{formatDateTime(doneTarget.scheduledAt)}</span> đã hoàn tất.
                        </p>
                    ) : null
                }
                confirmLabel="Đánh dấu xong"
                onConfirm={handleConfirmDone}
            />
        </div>
    );
}
