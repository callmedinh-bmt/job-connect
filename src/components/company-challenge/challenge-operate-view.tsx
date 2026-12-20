"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    AlertCircle,
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    CheckCircle,
    Copy01,
    Edit03,
    LinkExternal01,
    MessageChatCircle,
    Send01,
    ShieldTick,
    SlashCircle01,
} from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { TextArea } from "@/components/base/textarea/textarea";
import { CriteriaTable } from "@/components/challenge/criteria-table";
import { formatBenefitRange } from "@/components/challenge/types";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError } from "@/components/shared/field-error";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Timeline, type TimelineItem } from "@/components/shared/timeline";
import { useToast } from "@/components/shared/toast";
import { apiFetch, ApiError, describeError } from "@/components/shared/use-api";
import { formatDate, formatDateTime, formatNumber, timeLeft } from "@/lib/datetime";
import type { ChallengeStatus } from "@/modules/common/enums";
import { CHALLENGE_STATUS_LABEL, IP_LABEL, WORK_MODE_LABEL } from "@/modules/common/labels";
import { canTransitionChallenge } from "@/modules/common/state-machine";
import { CancelChallengeDialog } from "./cancel-challenge-dialog";
import {
    CANCELLABLE_STATUSES,
    EDITABLE_STATUSES,
    REVIEW_SECTION_LABELS,
    getNextDeadlineInfo,
    renderSafeMarkdownPreview,
    type ChallengeOperateData,
} from "./types";

interface ManualAdvanceSpec {
    to: ChallengeStatus;
    label: string;
    title: string;
    description: string;
    destructive?: boolean;
}

const MANUAL_ADVANCE_MAP: Partial<Record<ChallengeStatus, ManualAdvanceSpec>> = {
    OPEN: {
        to: "SCREENING",
        label: "Đóng nhận đơn & lọc hồ sơ",
        title: "Chuyển sang giai đoạn Lọc hồ sơ",
        description:
            "Bài toán sẽ ngừng nhận đơn mới sớm hơn hạn định và chuyển sang giai đoạn Lọc hồ sơ để bạn chọn ứng viên vào vòng làm bài.",
    },
    SCREENING: {
        to: "IN_PROGRESS",
        label: "Bắt đầu vòng làm bài",
        title: "Chuyển sang giai đoạn Đang làm bài",
        description:
            "Các ứng viên đã được chọn vào vòng làm bài sẽ có thể nộp sản phẩm. Yêu cầu có ít nhất 1 ứng viên đang ở trạng thái Vào vòng làm bài.",
    },
    IN_PROGRESS: {
        to: "GRADING",
        label: "Đóng nộp bài & sang chấm điểm",
        title: "Đóng nhận bài sớm và chuyển sang Chấm điểm",
        description:
            "Hệ thống sẽ ngừng nhận bài nộp ngay lập tức. Các ứng viên vào vòng làm bài nhưng chưa nộp sẽ bị chuyển sang trạng thái Quá hạn nộp.",
        destructive: true,
    },
};

const PUBLIC_STATUSES: ReadonlySet<ChallengeStatus> = new Set([
    "OPEN",
    "SCREENING",
    "IN_PROGRESS",
    "GRADING",
    "CLOSED",
]);

const REVIEW_DECISION_BADGE = {
    APPROVE: { label: "Đã duyệt", color: "success" as const },
    REQUEST_CHANGES: { label: "Yêu cầu chỉnh sửa", color: "orange" as const },
    REJECT: { label: "Từ chối", color: "error" as const },
};

function describeAuditAction(event: ChallengeOperateData["auditEvents"][number]): string {
    switch (event.action) {
        case "challenge.create":
            return "Tạo bản nháp bài toán";
        case "challenge.clone":
            return "Nhân bản bài toán thành bản nháp mới";
        case "challenge.submit":
            return "Gửi bài toán để nhà trường duyệt";
        case "challenge.review.approve":
            return "Nhà trường phê duyệt bài toán";
        case "challenge.review.request_changes":
            return "Nhà trường yêu cầu chỉnh sửa";
        case "challenge.review.reject":
            return "Nhà trường từ chối bài toán";
        case "challenge.cancel":
            return "Hủy bài toán";
        case "challenge.advance":
        case "challenge.scheduled_transition": {
            const toLabel =
                event.afterStatus && event.afterStatus in CHALLENGE_STATUS_LABEL
                    ? CHALLENGE_STATUS_LABEL[event.afterStatus as ChallengeStatus].label
                    : event.afterStatus ?? "trạng thái mới";
            return event.action === "challenge.scheduled_transition"
                ? `Hệ thống tự động chuyển sang “${toLabel}”`
                : `Chuyển trạng thái sang “${toLabel}”`;
        }
        default:
            return event.action;
    }
}

export interface ChallengeOperateViewProps {
    data: ChallengeOperateData;
    canWrite: boolean;
    initialTab: "overview" | "qa";
}

export function ChallengeOperateView({ data, canWrite, initialTab }: ChallengeOperateViewProps) {
    const router = useRouter();
    const toast = useToast();

    const [activeTab, setActiveTab] = useState<"overview" | "qa">(initialTab);
    const [advanceOpen, setAdvanceOpen] = useState(false);
    const [submitOpen, setSubmitOpen] = useState(false);
    const [cancelOpen, setCancelOpen] = useState(false);
    const [cloning, setCloning] = useState(false);

    // State cho trả lời Hỏi đáp
    const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
    const [replyErrors, setReplyErrors] = useState<Record<string, string>>({});
    const [replyingId, setReplyingId] = useState<string | null>(null);

    const canEdit = canWrite && EDITABLE_STATUSES.has(data.status);
    const canCancel = canWrite && CANCELLABLE_STATUSES.has(data.status);
    const isPublic = PUBLIC_STATUSES.has(data.status);
    const advanceSpec = useMemo(() => {
        if (!canWrite) return null;
        const spec = MANUAL_ADVANCE_MAP[data.status];
        if (!spec || !canTransitionChallenge(data.status, spec.to)) return null;
        return spec;
    }, [canWrite, data.status]);

    const nextDeadline = getNextDeadlineInfo(data);
    const remainingSlots = Math.max(0, data.candidateSlots - data.stats.shortlistedCount);
    const unansweredCount = data.questions.filter((q) => !q.answer).length;
    const latestReview = data.reviews[0] ?? null;

    const contextHtml = useMemo(() => renderSafeMarkdownPreview(data.context), [data.context]);
    const problemHtml = useMemo(() => renderSafeMarkdownPreview(data.problem), [data.problem]);
    const requirementsHtml = useMemo(() => renderSafeMarkdownPreview(data.requirements), [data.requirements]);
    const deliverablesHtml = useMemo(() => renderSafeMarkdownPreview(data.deliverables), [data.deliverables]);
    const benefitsHtml = useMemo(() => renderSafeMarkdownPreview(data.benefitsText), [data.benefitsText]);
    const ipTermsHtml = useMemo(() => renderSafeMarkdownPreview(data.ipTermsText), [data.ipTermsText]);

    const statusTimeline: TimelineItem[] = useMemo(() => {
        if (data.auditEvents.length > 0) {
            return data.auditEvents.map((ev) => ({
                id: ev.id,
                title: describeAuditAction(ev),
                actor: ev.actorName ?? "Hệ thống",
                at: ev.createdAt,
                reason: ev.reason,
            }));
        }
        return [
            {
                id: "created",
                title: "Tạo bài toán",
                at: data.createdAt,
            },
        ];
    }, [data.auditEvents, data.createdAt]);

    const scheduleTimeline: TimelineItem[] = useMemo(() => {
        const list: TimelineItem[] = [];
        if (data.opensAt) list.push({ id: "opens", title: "Mở nhận đơn", at: data.opensAt });
        if (data.applyDeadline) list.push({ id: "apply", title: "Hạn nộp đơn ứng tuyển", at: data.applyDeadline });
        if (data.workStartsAt) list.push({ id: "work", title: "Bắt đầu vòng làm bài", at: data.workStartsAt });
        if (data.submitDeadline) list.push({ id: "submit", title: "Hạn nộp bài làm", at: data.submitDeadline });
        if (data.resultsDueAt) list.push({ id: "results-due", title: "Hạn công bố kết quả", at: data.resultsDueAt });
        if (data.resultsPublishedAt) list.push({ id: "results-pub", title: "Đã công bố kết quả", at: data.resultsPublishedAt });
        return list;
    }, [data]);

    const handleAdvance = async () => {
        if (!advanceSpec) return;
        await apiFetch(`/api/v1/challenges/${data.id}/advance`, {
            method: "POST",
            body: { to: advanceSpec.to },
        });
        toast.success(`Đã chuyển trạng thái bài toán sang “${CHALLENGE_STATUS_LABEL[advanceSpec.to].label}”.`);
        router.refresh();
    };

    const handleSubmitReview = async () => {
        await apiFetch(`/api/v1/challenges/${data.id}/submit-review`, { method: "POST" });
        toast.success("Đã gửi bài toán sang nhà trường chờ duyệt.");
        router.refresh();
    };

    const handleClone = async () => {
        if (cloning) return;
        setCloning(true);
        try {
            const res = await apiFetch<{ id?: string; data?: { id: string } }>(
                `/api/v1/challenges/${data.id}/clone`,
                { method: "POST" },
            );
            const newId = res.id ?? res.data?.id;
            toast.success("Đã nhân bản bài toán thành bản nháp mới.");
            if (newId) {
                router.push(`/company/challenges/${newId}/edit`);
            } else {
                router.refresh();
            }
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setCloning(false);
        }
    };

    const handleAnswerQuestion = async (questionId: string) => {
        const text = (replyDrafts[questionId] ?? "").trim();
        if (!text) {
            setReplyErrors((prev) => ({ ...prev, [questionId]: "Vui lòng nhập nội dung trả lời." }));
            return;
        }
        setReplyingId(questionId);
        setReplyErrors((prev) => {
            const next = { ...prev };
            delete next[questionId];
            return next;
        });

        try {
            await apiFetch(`/api/v1/challenges/${data.id}/questions/${questionId}/answer`, {
                method: "POST",
                body: { answer: text },
            });
            toast.success("Đã gửi câu trả lời công khai tới sinh viên.");
            setReplyDrafts((prev) => {
                const next = { ...prev };
                delete next[questionId];
                return next;
            });
            router.refresh();
        } catch (err) {
            const msg =
                err instanceof ApiError && err.fields.answer ? err.fields.answer : describeError(err);
            setReplyErrors((prev) => ({ ...prev, [questionId]: msg }));
        } finally {
            setReplyingId(null);
        }
    };

    return (
        <div className="flex flex-col gap-6">
            {/* Điều hướng quay lại + tiêu đề + hành động chính */}
            <div className="flex flex-col gap-3">
                <Link
                    href="/company/challenges"
                    className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-tertiary hover:text-brand-secondary"
                >
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    Danh sách bài toán
                </Link>

                <PageHeader
                    title={data.title}
                    badge={<StatusBadge kind="challenge" status={data.status} size="sm" />}
                    description={`${data.field} · ${WORK_MODE_LABEL[data.workMode]}${data.location ? ` · ${data.location}` : ""}${data.position ? ` · Vị trí: ${data.position}` : ""}`}
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            {isPublic && (
                                <Button
                                    href={`/challenges/${data.id}`}
                                    color="tertiary"
                                    size="md"
                                    iconTrailing={LinkExternal01}
                                >
                                    Trang công khai
                                </Button>
                            )}
                            {canEdit && (
                                <Button
                                    href={`/company/challenges/${data.id}/edit`}
                                    color="secondary"
                                    size="md"
                                    iconLeading={Edit03}
                                >
                                    Chỉnh sửa
                                </Button>
                            )}
                            {canEdit && (
                                <Button
                                    type="button"
                                    color="primary"
                                    size="md"
                                    iconLeading={Send01}
                                    onClick={() => setSubmitOpen(true)}
                                >
                                    Gửi duyệt
                                </Button>
                            )}
                            {advanceSpec && (
                                <Button
                                    type="button"
                                    color="primary"
                                    size="md"
                                    iconTrailing={ArrowRight}
                                    onClick={() => setAdvanceOpen(true)}
                                >
                                    {advanceSpec.label}
                                </Button>
                            )}
                            {canWrite && (
                                <Button
                                    type="button"
                                    color="secondary"
                                    size="md"
                                    iconLeading={Copy01}
                                    isLoading={cloning}
                                    onClick={handleClone}
                                >
                                    Nhân bản
                                </Button>
                            )}
                            {canCancel && (
                                <Button
                                    type="button"
                                    color="secondary-destructive"
                                    size="md"
                                    iconLeading={SlashCircle01}
                                    onClick={() => setCancelOpen(true)}
                                >
                                    Hủy bài toán
                                </Button>
                            )}
                        </div>
                    }
                />
            </div>

            {/* Tóm tắt đầu trang dạng dải thông số gọn */}
            <dl className="grid grid-cols-2 gap-4 rounded-xl border border-secondary bg-primary p-4 text-sm sm:grid-cols-4">
                <div className="flex flex-col gap-0.5">
                    <dt className="text-xs text-tertiary">Tổng đơn ứng tuyển</dt>
                    <dd className="tabular text-lg font-semibold text-primary">
                        {formatNumber(data.stats.applicationsCount)} đơn
                    </dd>
                    <dd className="text-xs text-tertiary">
                        {formatNumber(data.positions)} vị trí tuyển
                    </dd>
                </div>

                <div className="flex flex-col gap-0.5">
                    <dt className="text-xs text-tertiary">Suất làm bài còn lại</dt>
                    <dd className="tabular text-lg font-semibold text-primary">
                        {formatNumber(remainingSlots)} / {formatNumber(data.candidateSlots)} suất
                    </dd>
                    <dd className="text-xs text-tertiary">
                        Đã chọn {formatNumber(data.stats.shortlistedCount)} ứng viên
                    </dd>
                </div>

                <div className="flex flex-col gap-0.5">
                    <dt className="text-xs text-tertiary">Bài nộp & Chấm điểm</dt>
                    <dd className="tabular text-lg font-semibold text-primary">
                        {formatNumber(data.stats.pendingGradingCount)} chờ chấm
                    </dd>
                    <dd className="text-xs text-tertiary">
                        {formatNumber(data.stats.submittedCount)} đã nộp · {formatNumber(data.stats.gradedCount)} đã chấm
                    </dd>
                </div>

                <div className="flex flex-col gap-0.5">
                    <dt className="text-xs text-tertiary">{nextDeadline.label}</dt>
                    <dd className="tabular text-lg font-semibold text-primary">
                        {nextDeadline.at ? formatDate(nextDeadline.at) : "Chưa đặt"}
                    </dd>
                    <dd className="text-xs text-tertiary">
                        {nextDeadline.at ? timeLeft(nextDeadline.at) : "Cập nhật trong phần Chỉnh sửa"}
                    </dd>
                </div>
            </dl>

            {/* Cảnh báo khi bài toán bị hủy hoặc cần chỉnh sửa */}
            {data.status === "CANCELLED" && data.cancelReason && (
                <div role="alert" className="flex items-start gap-3 rounded-xl border border-error_subtle bg-error-primary p-4 text-sm">
                    <AlertCircle className="mt-0.5 size-5 shrink-0 text-fg-error-primary" aria-hidden="true" />
                    <div>
                        <p className="font-semibold text-error-primary">Bài toán đã bị hủy</p>
                        <p className="mt-0.5 text-secondary">Lý do: {data.cancelReason}</p>
                    </div>
                </div>
            )}

            {(data.status === "CHANGES_REQUESTED" || data.status === "REJECTED") && latestReview && (
                <div
                    role="status"
                    className={`flex flex-col gap-3 rounded-xl border p-4 text-sm ${
                        data.status === "REJECTED"
                            ? "border-error_subtle bg-error-primary"
                            : "border-warning bg-warning-primary"
                    }`}
                >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                            <AlertTriangle
                                className={`mt-0.5 size-5 shrink-0 ${
                                    data.status === "REJECTED" ? "text-fg-error-primary" : "text-fg-warning-primary"
                                }`}
                                aria-hidden="true"
                            />
                            <div>
                                <p className="font-semibold text-primary">
                                    {data.status === "REJECTED"
                                        ? "Nhà trường đã từ chối bài toán"
                                        : "Nhà trường yêu cầu chỉnh sửa"}
                                </p>
                                <p className="mt-0.5 text-secondary">{latestReview.reason}</p>
                                <p className="mt-1 text-xs text-tertiary">
                                    Bởi {latestReview.reviewerName} lúc {formatDateTime(latestReview.createdAt)}
                                </p>
                            </div>
                        </div>
                        {canEdit && (
                            <Button href={`/company/challenges/${data.id}/edit`} color="secondary" size="sm" iconLeading={Edit03}>
                                Chỉnh sửa & gửi lại
                            </Button>
                        )}
                    </div>
                    {Object.keys(latestReview.sectionComments).length > 0 && (
                        <dl className="grid grid-cols-1 gap-2 border-t border-secondary pt-3 sm:grid-cols-2">
                            {Object.entries(latestReview.sectionComments).map(([k, v]) => (
                                <div key={k} className="rounded-lg bg-primary px-3 py-2">
                                    <dt className="text-xs font-semibold text-primary">
                                        {REVIEW_SECTION_LABELS[k] ?? k}
                                    </dt>
                                    <dd className="mt-0.5 text-xs text-secondary">{v}</dd>
                                </div>
                            ))}
                        </dl>
                    )}
                </div>
            )}

            {/* Thanh điều hướng tab (gồm tab tại chỗ và tab liên kết sang route con) */}
            <nav aria-label="Phân mục quản lý bài toán" className="border-b border-secondary">
                <ul className="flex flex-wrap items-center gap-1 -mb-px">
                    <li>
                        <button
                            type="button"
                            onClick={() => setActiveTab("overview")}
                            aria-current={activeTab === "overview" ? "page" : undefined}
                            className={`inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-brand ${
                                activeTab === "overview"
                                    ? "border-fg-brand-primary_alt text-brand-secondary"
                                    : "border-transparent text-tertiary hover:text-primary"
                            }`}
                        >
                            Tổng quan
                        </button>
                    </li>
                    <li>
                        <Link
                            href={`/company/challenges/${data.id}/applicants`}
                            className="inline-flex items-center gap-2 border-b-2 border-transparent px-3 py-2.5 text-sm font-semibold text-tertiary transition hover:text-primary"
                        >
                            Ứng viên
                            <Badge size="sm" type="pill-color" color="gray">
                                {data.stats.applicationsCount}
                            </Badge>
                        </Link>
                    </li>
                    <li>
                        <Link
                            href={`/company/challenges/${data.id}/grading`}
                            className="inline-flex items-center gap-2 border-b-2 border-transparent px-3 py-2.5 text-sm font-semibold text-tertiary transition hover:text-primary"
                        >
                            Chấm bài
                            {data.stats.pendingGradingCount > 0 && (
                                <Badge size="sm" type="pill-color" color="brand">
                                    {data.stats.pendingGradingCount}
                                </Badge>
                            )}
                        </Link>
                    </li>
                    <li>
                        <Link
                            href={`/company/challenges/${data.id}/ranking`}
                            className="inline-flex items-center gap-2 border-b-2 border-transparent px-3 py-2.5 text-sm font-semibold text-tertiary transition hover:text-primary"
                        >
                            Xếp hạng
                        </Link>
                    </li>
                    <li>
                        <button
                            type="button"
                            onClick={() => setActiveTab("qa")}
                            aria-current={activeTab === "qa" ? "page" : undefined}
                            className={`inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-brand ${
                                activeTab === "qa"
                                    ? "border-fg-brand-primary_alt text-brand-secondary"
                                    : "border-transparent text-tertiary hover:text-primary"
                            }`}
                        >
                            Hỏi đáp
                            {unansweredCount > 0 ? (
                                <Badge size="sm" type="pill-color" color="warning">
                                    {unansweredCount} chưa trả lời
                                </Badge>
                            ) : (
                                <Badge size="sm" type="pill-color" color="gray">
                                    {data.questions.length}
                                </Badge>
                            )}
                        </button>
                    </li>
                    <li>
                        <Link
                            href={`/company/challenges/${data.id}/interviews`}
                            className="inline-flex items-center gap-2 border-b-2 border-transparent px-3 py-2.5 text-sm font-semibold text-tertiary transition hover:text-primary"
                        >
                            Phỏng vấn
                            {data.stats.interviewsCount > 0 && (
                                <Badge size="sm" type="pill-color" color="gray">
                                    {data.stats.interviewsCount}
                                </Badge>
                            )}
                        </Link>
                    </li>
                </ul>
            </nav>

            {/* Nội dung tab Tổng quan */}
            {activeTab === "overview" && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <div className="flex flex-col gap-6 lg:col-span-8">
                        <section className="rounded-xl border border-secondary bg-primary p-6">
                            <h2 className="text-base font-semibold text-primary">Nội dung bài toán</h2>
                            {data.summary && (
                                <p className="mt-2 text-sm text-secondary">{data.summary}</p>
                            )}

                            {contextHtml && (
                                <div className="mt-5 border-t border-secondary pt-4">
                                    <h3 className="text-sm font-semibold text-primary">Bối cảnh</h3>
                                    <div
                                        className="prose prose-sm mt-2 max-w-none text-secondary"
                                        dangerouslySetInnerHTML={{ __html: contextHtml }}
                                    />
                                </div>
                            )}

                            <div className="mt-5 border-t border-secondary pt-4">
                                <h3 className="text-sm font-semibold text-primary">Vấn đề cần giải quyết</h3>
                                {problemHtml ? (
                                    <div
                                        className="prose prose-sm mt-2 max-w-none text-secondary"
                                        dangerouslySetInnerHTML={{ __html: problemHtml }}
                                    />
                                ) : (
                                    <p className="mt-1 text-sm text-tertiary">Chưa nhập mô tả vấn đề.</p>
                                )}
                            </div>

                            {requirementsHtml && (
                                <div className="mt-5 border-t border-secondary pt-4">
                                    <h3 className="text-sm font-semibold text-primary">Yêu cầu kỹ thuật</h3>
                                    <div
                                        className="prose prose-sm mt-2 max-w-none text-secondary"
                                        dangerouslySetInnerHTML={{ __html: requirementsHtml }}
                                    />
                                </div>
                            )}

                            <div className="mt-5 border-t border-secondary pt-4">
                                <h3 className="text-sm font-semibold text-primary">Sản phẩm cần nộp</h3>
                                {deliverablesHtml ? (
                                    <div
                                        className="prose prose-sm mt-2 max-w-none text-secondary"
                                        dangerouslySetInnerHTML={{ __html: deliverablesHtml }}
                                    />
                                ) : (
                                    <p className="mt-1 text-sm text-tertiary">Chưa mô tả sản phẩm nộp.</p>
                                )}
                            </div>
                        </section>

                        <section className="rounded-xl border border-secondary bg-primary p-6">
                            <h2 className="mb-3 text-base font-semibold text-primary">Tiêu chí chấm điểm</h2>
                            <CriteriaTable criteria={data.criteria} locked={Boolean(data.criteriaLockedAt)} />
                        </section>

                        <section className="rounded-xl border border-secondary bg-primary p-6">
                            <h2 className="text-base font-semibold text-primary">Kỹ năng, Quyền lợi & Sở hữu bài làm</h2>
                            <div className="mt-4 flex flex-col gap-4">
                                {data.skills.length > 0 && (
                                    <div>
                                        <h3 className="text-xs font-semibold uppercase tracking-wide text-tertiary">
                                            Kỹ năng yêu cầu
                                        </h3>
                                        <div className="mt-2 flex flex-wrap gap-2">
                                            {data.skills.map((sk) => (
                                                <Badge
                                                    key={sk.id}
                                                    size="md"
                                                    type="color"
                                                    color={sk.kind === "REQUIRED" ? "brand" : "gray"}
                                                >
                                                    {sk.name} ({sk.kind === "REQUIRED" ? "Bắt buộc" : "Ưu tiên"} · Mức {sk.level}/5)
                                                </Badge>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                <div className="border-t border-secondary pt-4">
                                    <h3 className="text-sm font-semibold text-primary">Quyền lợi</h3>
                                    <p className="mt-1 text-sm font-medium text-brand-secondary">
                                        {formatBenefitRange(data.benefitType, data.benefitMin, data.benefitMax)}
                                    </p>
                                    {benefitsHtml && (
                                        <div
                                            className="prose prose-sm mt-2 max-w-none text-secondary"
                                            dangerouslySetInnerHTML={{ __html: benefitsHtml }}
                                        />
                                    )}
                                </div>

                                <div className="border-t border-secondary pt-4">
                                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-primary">
                                        <ShieldTick className="size-4 text-brand-secondary" aria-hidden="true" />
                                        Sở hữu bài làm: {IP_LABEL[data.ipOwnership]}
                                    </h3>
                                    {ipTermsHtml ? (
                                        <div
                                            className="prose prose-sm mt-2 max-w-none text-secondary"
                                            dangerouslySetInnerHTML={{ __html: ipTermsHtml }}
                                        />
                                    ) : (
                                        <p className="mt-1 text-sm text-tertiary">
                                            Áp dụng quy định mặc định: bài làm thuộc quyền sở hữu của sinh viên.
                                        </p>
                                    )}
                                </div>
                            </div>
                        </section>
                    </div>

                    {/* Cột phải: Mốc thời gian, Dòng thời gian trạng thái, Lịch sử duyệt */}
                    <aside className="flex flex-col gap-6 lg:col-span-4">
                        <section className="rounded-xl border border-secondary bg-primary p-5">
                            <h2 className="mb-4 text-base font-semibold text-primary">Mốc thời gian bài toán</h2>
                            {scheduleTimeline.length > 0 ? (
                                <Timeline items={scheduleTimeline} label="Mốc thời gian bài toán" />
                            ) : (
                                <p className="text-sm text-tertiary">Chưa thiết lập các mốc thời gian.</p>
                            )}
                        </section>

                        <section className="rounded-xl border border-secondary bg-primary p-5">
                            <h2 className="mb-4 text-base font-semibold text-primary">Dòng thời gian trạng thái</h2>
                            <Timeline items={statusTimeline} label="Lịch sử chuyển trạng thái" />
                        </section>

                        <section className="rounded-xl border border-secondary bg-primary p-5">
                            <h2 className="mb-4 text-base font-semibold text-primary">
                                Lịch sử duyệt của nhà trường ({data.reviews.length})
                            </h2>
                            {data.reviews.length === 0 ? (
                                <p className="text-sm text-tertiary">Chưa có lượt duyệt nào từ nhà trường.</p>
                            ) : (
                                <ul className="flex flex-col divide-y divide-secondary">
                                    {data.reviews.map((rev) => {
                                        const badgeInfo = REVIEW_DECISION_BADGE[rev.decision];
                                        return (
                                            <li key={rev.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <Badge size="sm" type="color" color={badgeInfo.color}>
                                                        {badgeInfo.label}
                                                    </Badge>
                                                    <span className="tabular text-xs text-tertiary">
                                                        {formatDateTime(rev.createdAt)}
                                                    </span>
                                                </div>
                                                <p className="text-sm text-primary">{rev.reason}</p>
                                                <p className="text-xs text-tertiary">
                                                    Cán bộ duyệt: {rev.reviewerName} (phiên bản {rev.version})
                                                </p>
                                                {Object.keys(rev.sectionComments).length > 0 && (
                                                    <ul className="mt-1 flex flex-col gap-1 rounded-lg bg-secondary_subtle p-2.5 text-xs text-secondary">
                                                        {Object.entries(rev.sectionComments).map(([sec, note]) => (
                                                            <li key={sec}>
                                                                <span className="font-semibold text-primary">
                                                                    {REVIEW_SECTION_LABELS[sec] ?? sec}:{" "}
                                                                </span>
                                                                {note}
                                                            </li>
                                                        ))}
                                                    </ul>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </section>
                    </aside>
                </div>
            )}

            {/* Nội dung tab Hỏi đáp */}
            {activeTab === "qa" && (
                <section aria-label="Hỏi đáp về bài toán" className="rounded-xl border border-secondary bg-primary p-6">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-base font-semibold text-primary">
                                Hỏi đáp công khai ({data.questions.length})
                            </h2>
                            <p className="text-sm text-tertiary">
                                Câu trả lời của doanh nghiệp hiển thị công khai trên trang bài toán để mọi sinh viên cùng nắm rõ đề bài.
                            </p>
                        </div>
                    </div>

                    {data.questions.length === 0 ? (
                        <EmptyState
                            icon={MessageChatCircle}
                            title="Chưa có câu hỏi nào"
                            description="Khi sinh viên đặt câu hỏi trên trang công khai của bài toán, câu hỏi sẽ xuất hiện tại đây để bạn phản hồi."
                        />
                    ) : (
                        <ul className="flex flex-col divide-y divide-secondary">
                            {data.questions.map((q) => {
                                const draftReply = replyDrafts[q.id] ?? q.answer ?? "";
                                const isReplying = replyingId === q.id;
                                return (
                                    <li key={q.id} className="flex flex-col gap-3 py-5 first:pt-0 last:pb-0">
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div className="flex flex-col gap-1">
                                                <p className="text-sm font-semibold text-primary">{q.question}</p>
                                                <p className="tabular text-xs text-tertiary">
                                                    Hỏi bởi {q.askerName} · {formatDateTime(q.createdAt)}
                                                </p>
                                            </div>
                                            <Badge size="sm" type="color" color={q.answer ? "success" : "warning"}>
                                                {q.answer ? "Đã trả lời" : "Chưa trả lời"}
                                            </Badge>
                                        </div>

                                        {q.answer && (
                                            <div className="rounded-lg border border-secondary bg-secondary_subtle p-3.5 text-sm">
                                                <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                                                    <CheckCircle className="size-4 text-fg-success-primary" aria-hidden="true" />
                                                    Phản hồi hiện tại
                                                    {q.answeredAt && (
                                                        <span className="font-normal text-tertiary">
                                                            · {formatDateTime(q.answeredAt)}
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="mt-1 whitespace-pre-line text-secondary">{q.answer}</p>
                                            </div>
                                        )}

                                        <div className="flex flex-col gap-2">
                                            <TextArea
                                                label={q.answer ? "Cập nhật câu trả lời" : "Trả lời câu hỏi này"}
                                                rows={3}
                                                value={draftReply}
                                                onChange={(val) => {
                                                    setReplyDrafts((prev) => ({ ...prev, [q.id]: val }));
                                                    if (replyErrors[q.id]) {
                                                        setReplyErrors((prev) => {
                                                            const next = { ...prev };
                                                            delete next[q.id];
                                                            return next;
                                                        });
                                                    }
                                                }}
                                                isInvalid={Boolean(replyErrors[q.id])}
                                                placeholder="Nhập câu trả lời rõ ràng cho sinh viên..."
                                            />
                                            <FieldError message={replyErrors[q.id]} />
                                            <div className="flex justify-end">
                                                <Button
                                                    type="button"
                                                    color="primary"
                                                    size="sm"
                                                    iconLeading={Send01}
                                                    isLoading={isReplying}
                                                    onClick={() => void handleAnswerQuestion(q.id)}
                                                >
                                                    {q.answer ? "Cập nhật trả lời" : "Gửi câu trả lời"}
                                                </Button>
                                            </div>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>
            )}

            {/* Hộp thoại xác nhận chuyển trạng thái */}
            {advanceSpec && (
                <ConfirmDialog
                    isOpen={advanceOpen}
                    onOpenChange={setAdvanceOpen}
                    title={advanceSpec.title}
                    description={advanceSpec.description}
                    confirmLabel={advanceSpec.label}
                    destructive={advanceSpec.destructive}
                    onConfirm={handleAdvance}
                />
            )}

            {/* Hộp thoại gửi duyệt */}
            <ConfirmDialog
                isOpen={submitOpen}
                onOpenChange={setSubmitOpen}
                title="Gửi bài toán để nhà trường duyệt"
                description="Hệ thống sẽ kiểm tra đủ điều kiện hợp lệ (mô tả vấn đề, sản phẩm nộp, 3–8 tiêu chí tổng 100%, kỹ năng bắt buộc, 4 mốc thời gian) và chuyển bài toán sang Chờ duyệt."
                confirmLabel="Gửi duyệt"
                onConfirm={handleSubmitReview}
            />

            {/* Hộp thoại hủy bài toán kèm lý do */}
            <CancelChallengeDialog
                challengeId={data.id}
                challengeTitle={data.title}
                isOpen={cancelOpen}
                onOpenChange={setCancelOpen}
            />
        </div>
    );
}
