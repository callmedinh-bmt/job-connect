"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    AlertTriangle,
    ArrowLeft,
    Building07,
    CheckCircle,
    Clock,
    GitCommit,
    XCircle,
} from "@untitledui/icons";
import { Badge, BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { TextArea } from "@/components/base/textarea/textarea";
import { AttachmentList } from "@/components/challenge/attachment-list";
import { CriteriaTable } from "@/components/challenge/criteria-table";
import type { ChallengeAttachmentItem, ChallengeCriterionItem } from "@/components/challenge/types";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter } from "@/components/shared/form-section";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime, formatNumber, formatVnd } from "@/lib/datetime";
import type { IpOwnership, WorkMode } from "@/modules/common/enums";
import { IP_LABEL, WORK_MODE_LABEL } from "@/modules/common/labels";
import { cx } from "@/utils/cx";
import { VersionDiff, type DiffSnapshot } from "./version-diff";

export interface ReviewHistoryEntry {
    id: string;
    reviewerName: string;
    decision: "APPROVE" | "REQUEST_CHANGES" | "REJECT";
    reason: string;
    checklist: Record<string, boolean>;
    sectionComments: Record<string, string>;
    version: number;
    createdAt: string;
}

export interface ReviewChallengeDetail {
    id: string;
    status: string;
    version: number;
    title: string;
    summary: string;
    field: string;
    position: string;
    workMode: WorkMode;
    location: string;
    contextHtml: string;
    problemHtml: string;
    requirementsHtml: string;
    deliverablesHtml: string;
    benefitType: string;
    benefitMin: number | null;
    benefitMax: number | null;
    benefitsHtml: string;
    ipOwnership: IpOwnership;
    ipTermsHtml: string;
    estimatedHours: number;
    candidateSlots: number;
    positions: number;
    opensAt: string | null;
    applyDeadline: string | null;
    workStartsAt: string | null;
    submitDeadline: string | null;
    resultsDueAt: string | null;
    gpaFilterEnabled: boolean;
    minGpa: string | null;
    targetYears: number[];
    hoursPerWeek: number | null;
    criteriaLockedAt: string | null;
    createdAt: string;
    updatedAt: string;
    company: {
        id: string;
        name: string;
        industry: string;
        size: string;
        status: string;
    };
    skills: {
        id: string;
        skillId: string;
        name: string;
        kind: string;
        level: number;
    }[];
    criteria: ChallengeCriterionItem[];
    attachments: ChallengeAttachmentItem[];
}

export interface ReviewDetailViewProps {
    challenge: ReviewChallengeDetail;
    maxEstimatedHours: number;
    previousSnapshot: DiffSnapshot | null;
    currentSnapshot: DiffSnapshot;
    reviews: ReviewHistoryEntry[];
}

const CHECKLIST_ITEMS = [
    { key: "clearPrompt", label: "Đề bài rõ ràng, đủ ngữ cảnh và đầu ra cụ thể" },
    { key: "reasonableWorkload", label: "Khối lượng công việc và thời gian ước tính hợp lý" },
    { key: "measurableCriteria", label: "Tiêu chí chấm điểm đo lường được, tổng trọng số đúng 100%" },
    { key: "transparentBenefits", label: "Quyền lợi sinh viên minh bạch, đúng quy định" },
    { key: "fairTerms", label: "Điều khoản sở hữu trí tuệ công bằng cho sinh viên" },
] as const;

const COMMENT_SECTIONS = [
    { key: "problem", label: "Bối cảnh & đề bài" },
    { key: "requirements", label: "Yêu cầu & sản phẩm đầu ra" },
    { key: "criteria", label: "Tiêu chí chấm điểm" },
    { key: "benefits", label: "Quyền lợi & trợ cấp" },
    { key: "ipTerms", label: "Điều khoản sở hữu trí tuệ" },
    { key: "timeline", label: "Thời gian & khối lượng" },
] as const;

const DECISION_META = {
    APPROVE: { label: "Duyệt bài toán", short: "Đã duyệt", color: "success" as const, icon: CheckCircle },
    REQUEST_CHANGES: { label: "Yêu cầu chỉnh sửa", short: "Yêu cầu sửa", color: "orange" as const, icon: AlertTriangle },
    REJECT: { label: "Từ chối bài toán", short: "Từ chối", color: "error" as const, icon: XCircle },
};

type ContentTab = "content" | "diff" | "history";

export function ReviewDetailView({
    challenge,
    maxEstimatedHours,
    previousSnapshot,
    currentSnapshot,
    reviews,
}: ReviewDetailViewProps) {
    const router = useRouter();
    const toast = useToast();

    const [activeTab, setActiveTab] = useState<ContentTab>("content");
    const [checklist, setChecklist] = useState<Record<string, boolean>>(() =>
        Object.fromEntries(CHECKLIST_ITEMS.map((item) => [item.key, false])),
    );
    const [sectionComments, setSectionComments] = useState<Record<string, string>>({});
    const [decision, setDecision] = useState<"APPROVE" | "REQUEST_CHANGES" | "REJECT">("APPROVE");
    const [reason, setReason] = useState("");
    const [reasonError, setReasonError] = useState<string | null>(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    const canReview = challenge.status === "PENDING_REVIEW";
    const exceedsHours = challenge.estimatedHours > maxEstimatedHours;
    const checkedCount = CHECKLIST_ITEMS.filter((item) => checklist[item.key]).length;
    const requiredSkills = challenge.skills.filter((s) => s.kind === "REQUIRED");
    const preferredSkills = challenge.skills.filter((s) => s.kind !== "REQUIRED");

    const formatBenefitRange = () => {
        if (challenge.benefitMin != null && challenge.benefitMax != null) {
            return `${formatVnd(challenge.benefitMin)} – ${formatVnd(challenge.benefitMax)}`;
        }
        if (challenge.benefitMin != null) return `Từ ${formatVnd(challenge.benefitMin)}`;
        if (challenge.benefitMax != null) return `Đến ${formatVnd(challenge.benefitMax)}`;
        return "Theo mô tả";
    };

    const handleRequestSubmit = () => {
        const trimmed = reason.trim();
        if (!trimmed) {
            setReasonError("Bắt buộc nhập lý do quyết định.");
            return;
        }
        setReasonError(null);
        setConfirmOpen(true);
    };

    const handleConfirmReview = async () => {
        setSubmitting(true);
        try {
            const nonEmptyComments: Record<string, string> = {};
            for (const [k, v] of Object.entries(sectionComments)) {
                const t = v.trim();
                if (t) nonEmptyComments[k] = t;
            }
            await apiFetch(`/api/v1/challenges/${challenge.id}/review`, {
                method: "POST",
                body: {
                    decision,
                    reason: reason.trim(),
                    checklist,
                    sectionComments: nonEmptyComments,
                },
            });
            toast.success(`Đã ghi nhận quyết định: ${DECISION_META[decision].short}.`);
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
            throw err;
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="flex flex-col gap-6">
            <div className="flex items-center gap-2">
                <Button href="/school/reviews" color="tertiary" size="sm" iconLeading={ArrowLeft}>
                    Quay lại hàng chờ duyệt
                </Button>
            </div>

            <PageHeader
                title={challenge.title}
                description={
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <Link
                            href={`/school/companies/${challenge.company.id}`}
                            className="inline-flex items-center gap-1 font-medium text-brand-secondary hover:underline"
                        >
                            <Building07 className="size-4" aria-hidden="true" />
                            {challenge.company.name}
                        </Link>
                        <span>· {challenge.field}</span>
                        <span>· Phiên bản {challenge.version}</span>
                        <span className="tabular">· Cập nhật {formatDateTime(challenge.updatedAt)}</span>
                    </span>
                }
                badge={<StatusBadge kind="challenge" status={challenge.status} size="md" />}
            />

            {/* Cảnh báo vượt giới hạn giờ làm ước tính */}
            {exceedsHours && (
                <div
                    role="alert"
                    className="flex items-start gap-3 rounded-xl border border-error_subtle bg-error-primary/50 p-4"
                >
                    <AlertTriangle className="mt-0.5 size-5 shrink-0 text-fg-error-primary" aria-hidden="true" />
                    <div className="flex flex-col gap-0.5">
                        <p className="text-sm font-semibold text-error-primary">
                            Cảnh báo: Giờ làm ước tính vượt giới hạn quy định
                        </p>
                        <p className="text-sm text-secondary">
                            Bài toán khai báo <span className="tabular font-semibold text-primary">{formatNumber(challenge.estimatedHours)} giờ</span>, vượt ngưỡng tối đa{" "}
                            <span className="tabular font-semibold text-primary">{formatNumber(maxEstimatedHours)} giờ</span> của nhà trường. Vui lòng kiểm tra kỹ khối lượng hoặc yêu cầu doanh nghiệp điều chỉnh.
                        </p>
                    </div>
                </div>
            )}

            {/* Tabs nội dung / so sánh phiên bản / lịch sử duyệt */}
            <div role="tablist" aria-label="Nội dung kiểm duyệt" className="flex flex-wrap gap-2 border-b border-secondary pb-3">
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "content"}
                    onClick={() => setActiveTab("content")}
                    className={cx(
                        "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                        activeTab === "content"
                            ? "bg-brand-primary_alt text-brand-secondary ring-1 ring-brand"
                            : "bg-secondary text-secondary hover:bg-secondary_hover",
                    )}
                >
                    Nội dung bài toán
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "diff"}
                    onClick={() => setActiveTab("diff")}
                    className={cx(
                        "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                        activeTab === "diff"
                            ? "bg-brand-primary_alt text-brand-secondary ring-1 ring-brand"
                            : "bg-secondary text-secondary hover:bg-secondary_hover",
                    )}
                >
                    <GitCommit className="size-4" aria-hidden="true" />
                    <span>So sánh phiên bản trước</span>
                    {previousSnapshot && (
                        <Badge color="brand" size="sm">
                            v{previousSnapshot.version} → v{currentSnapshot.version}
                        </Badge>
                    )}
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "history"}
                    onClick={() => setActiveTab("history")}
                    className={cx(
                        "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                        activeTab === "history"
                            ? "bg-brand-primary_alt text-brand-secondary ring-1 ring-brand"
                            : "bg-secondary text-secondary hover:bg-secondary_hover",
                    )}
                >
                    <span>Lịch sử duyệt</span>
                    <span className="tabular rounded-full bg-primary px-1.5 py-0.5 text-xs font-semibold text-primary ring-1 ring-secondary">
                        {formatNumber(reviews.length)}
                    </span>
                </button>
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                {/* Cột trái: Nội dung chi tiết / So sánh / Lịch sử */}
                <div className="flex flex-col gap-6 xl:col-span-8">
                    {activeTab === "content" && (
                        <>
                            {/* Thông tin tổng quan bài toán */}
                            <section className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                                <h2 className="text-md font-semibold text-primary">Thông tin chung & mốc thời gian</h2>
                                <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                    <InfoItem label="Vị trí tuyển" value={challenge.position || "—"} />
                                    <InfoItem
                                        label="Hình thức làm việc"
                                        value={`${WORK_MODE_LABEL[challenge.workMode] ?? challenge.workMode}${challenge.location ? ` · ${challenge.location}` : ""}`}
                                    />
                                    <InfoItem
                                        label="Giờ làm ước tính"
                                        value={
                                            <span className={cx("tabular font-semibold", exceedsHours ? "text-error-primary" : "text-primary")}>
                                                {formatNumber(challenge.estimatedHours)} giờ (tối đa {formatNumber(maxEstimatedHours)} giờ)
                                            </span>
                                        }
                                    />
                                    <InfoItem
                                        label="Quy mô tuyển"
                                        value={`${formatNumber(challenge.positions)} vị trí / ${formatNumber(challenge.candidateSlots)} suất làm bài`}
                                    />
                                    <InfoItem label="Loại quyền lợi" value={`${challenge.benefitType} (${formatBenefitRange()})`} />
                                    <InfoItem
                                        label="Quyền sở hữu trí tuệ"
                                        value={IP_LABEL[challenge.ipOwnership] ?? challenge.ipOwnership}
                                    />
                                    <InfoItem label="Mở nhận đơn" value={formatDateTime(challenge.opensAt)} />
                                    <InfoItem label="Hạn nộp đơn" value={formatDateTime(challenge.applyDeadline)} />
                                    <InfoItem label="Bắt đầu làm bài" value={formatDateTime(challenge.workStartsAt)} />
                                    <InfoItem label="Hạn nộp bài" value={formatDateTime(challenge.submitDeadline)} />
                                    <InfoItem label="Hạn công bố kết quả" value={formatDateTime(challenge.resultsDueAt)} />
                                    <InfoItem
                                        label="Điều kiện sinh viên"
                                        value={
                                            [
                                                challenge.gpaFilterEnabled && challenge.minGpa ? `GPA >= ${challenge.minGpa}` : null,
                                                challenge.targetYears.length > 0 ? `Năm ${challenge.targetYears.join(", ")}` : null,
                                                challenge.hoursPerWeek ? `${challenge.hoursPerWeek} giờ/tuần` : null,
                                            ]
                                                .filter(Boolean)
                                                .join(" · ") || "Không giới hạn"
                                        }
                                    />
                                </dl>
                            </section>

                            {/* Nội dung chi tiết đã sanitize */}
                            <section className="flex flex-col gap-5 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                                <h2 className="text-md font-semibold text-primary">Nội dung đề bài</h2>

                                {challenge.summary && (
                                    <div className="flex flex-col gap-1">
                                        <h3 className="text-sm font-semibold text-primary">Tóm tắt</h3>
                                        <p className="text-sm text-secondary">{challenge.summary}</p>
                                    </div>
                                )}

                                <SanitizedSection title="Bối cảnh" html={challenge.contextHtml} />
                                <SanitizedSection title="Mô tả bài toán" html={challenge.problemHtml} />
                                <SanitizedSection title="Yêu cầu thực hiện" html={challenge.requirementsHtml} />
                                <SanitizedSection title="Sản phẩm đầu ra" html={challenge.deliverablesHtml} />
                                <SanitizedSection title="Quyền lợi sinh viên" html={challenge.benefitsHtml} />
                                <SanitizedSection title="Điều khoản sở hữu trí tuệ" html={challenge.ipTermsHtml} />
                            </section>

                            {/* Kỹ năng */}
                            <section className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                                <h2 className="text-md font-semibold text-primary">Kỹ năng yêu cầu & ưu tiên</h2>
                                {challenge.skills.length === 0 ? (
                                    <p className="text-sm text-tertiary">Bài toán chưa khai báo kỹ năng.</p>
                                ) : (
                                    <div className="flex flex-col gap-3">
                                        {requiredSkills.length > 0 && (
                                            <div className="flex flex-col gap-1.5">
                                                <span className="text-xs font-medium text-tertiary">Bắt buộc</span>
                                                <div className="flex flex-wrap gap-2">
                                                    {requiredSkills.map((s) => (
                                                        <Badge key={s.id} color="brand" size="md">
                                                            {s.name} · Mức {s.level}/5
                                                        </Badge>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {preferredSkills.length > 0 && (
                                            <div className="flex flex-col gap-1.5">
                                                <span className="text-xs font-medium text-tertiary">Ưu tiên</span>
                                                <div className="flex flex-wrap gap-2">
                                                    {preferredSkills.map((s) => (
                                                        <Badge key={s.id} color="gray" size="md">
                                                            {s.name} · Mức {s.level}/5
                                                        </Badge>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </section>

                            {/* Tiêu chí chấm điểm */}
                            <section className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                                <h2 className="text-md font-semibold text-primary">Tiêu chí chấm điểm</h2>
                                <CriteriaTable criteria={challenge.criteria} locked={Boolean(challenge.criteriaLockedAt)} />
                            </section>

                            {/* Tệp đính kèm */}
                            <section className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                                <h2 className="text-md font-semibold text-primary">Tệp đính kèm</h2>
                                <AttachmentList attachments={challenge.attachments} />
                            </section>
                        </>
                    )}

                    {activeTab === "diff" && (
                        <section className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                            <h2 className="text-md font-semibold text-primary">So sánh với phiên bản trước</h2>
                            {previousSnapshot ? (
                                <VersionDiff previous={previousSnapshot} current={currentSnapshot} />
                            ) : (
                                <p className="py-6 text-center text-sm text-tertiary">
                                    Bài toán chưa có phiên bản gửi duyệt trước đó để so sánh.
                                </p>
                            )}
                        </section>
                    )}

                    {activeTab === "history" && (
                        <section className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                            <h2 className="text-md font-semibold text-primary">Lịch sử kiểm duyệt</h2>
                            {reviews.length === 0 ? (
                                <p className="py-6 text-center text-sm text-tertiary">
                                    Chưa có quyết định kiểm duyệt nào cho bài toán này.
                                </p>
                            ) : (
                                <ul className="flex flex-col divide-y divide-secondary">
                                    {reviews.map((rev) => {
                                        const meta = DECISION_META[rev.decision];
                                        const commentEntries = Object.entries(rev.sectionComments ?? {}).filter(([, val]) => val.trim());
                                        return (
                                            <li key={rev.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <BadgeWithIcon color={meta.color} size="sm" iconLeading={meta.icon}>
                                                            {meta.short}
                                                        </BadgeWithIcon>
                                                        <span className="text-sm font-medium text-primary">{rev.reviewerName}</span>
                                                        <Badge color="gray" size="sm">
                                                            Phiên bản {rev.version}
                                                        </Badge>
                                                    </div>
                                                    <span className="tabular text-xs text-tertiary">
                                                        {formatDateTime(rev.createdAt)}
                                                    </span>
                                                </div>
                                                <p className="text-sm text-secondary">
                                                    <span className="font-medium text-primary">Lý do: </span>
                                                    {rev.reason}
                                                </p>
                                                {commentEntries.length > 0 && (
                                                    <div className="flex flex-col gap-1.5 rounded-lg bg-secondary p-3">
                                                        <span className="text-xs font-semibold text-tertiary">Nhận xét theo mục</span>
                                                        {commentEntries.map(([secKey, text]) => {
                                                            const label =
                                                                COMMENT_SECTIONS.find((s) => s.key === secKey)?.label ?? secKey;
                                                            return (
                                                                <p key={secKey} className="text-sm text-secondary">
                                                                    <span className="font-medium text-primary">{label}: </span>
                                                                    {text}
                                                                </p>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </section>
                    )}
                </div>

                {/* Cột phải: Bảng kiểm tra + Bình luận từng mục + Quyết định */}
                <aside className="flex flex-col gap-6 xl:col-span-4">
                    <section
                        aria-labelledby="review-panel-heading"
                        className="flex flex-col gap-5 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary xl:sticky xl:top-6"
                    >
                        <div className="flex flex-col gap-1">
                            <h2 id="review-panel-heading" className="text-md font-semibold text-primary">
                                Phiếu kiểm duyệt
                            </h2>
                            <p className="text-sm text-tertiary">
                                {canReview
                                    ? "Kiểm tra đầy đủ 5 tiêu chí, ghi nhận xét từng mục (nếu có) và nhập lý do quyết định."
                                    : "Bài toán không còn ở trạng thái Chờ duyệt. Bạn chỉ có thể xem lại nội dung và lịch sử."}
                            </p>
                        </div>

                        {canReview ? (
                            <>
                                {/* Checklist 5 tiêu chí */}
                                <fieldset className="flex flex-col gap-3 border-t border-secondary pt-4">
                                    <div className="flex items-center justify-between gap-2">
                                        <legend className="text-sm font-semibold text-primary">Danh sách kiểm tra</legend>
                                        <span className="tabular text-xs font-medium text-tertiary">
                                            {checkedCount}/{CHECKLIST_ITEMS.length} đạt
                                        </span>
                                    </div>
                                    <div className="flex flex-col gap-2.5">
                                        {CHECKLIST_ITEMS.map((item) => (
                                            <Checkbox
                                                key={item.key}
                                                isSelected={Boolean(checklist[item.key])}
                                                onChange={(checked: boolean) =>
                                                    setChecklist((cur) => ({ ...cur, [item.key]: checked }))
                                                }
                                                label={item.label}
                                            />
                                        ))}
                                    </div>
                                </fieldset>

                                {/* Bình luận theo từng mục */}
                                <details className="group border-t border-secondary pt-4">
                                    <summary className="cursor-pointer list-none text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
                                        <span className="flex items-center justify-between">
                                            <span>Bình luận theo từng mục (tùy chọn)</span>
                                            <span className="text-xs font-normal text-tertiary group-open:hidden">Mở rộng</span>
                                            <span className="hidden text-xs font-normal text-tertiary group-open:inline">Thu gọn</span>
                                        </span>
                                    </summary>
                                    <div className="mt-3 flex flex-col gap-3">
                                        {COMMENT_SECTIONS.map((sec) => (
                                            <TextArea
                                                key={sec.key}
                                                label={sec.label}
                                                placeholder={`Nhận xét cho mục ${sec.label.toLowerCase()}...`}
                                                rows={2}
                                                value={sectionComments[sec.key] ?? ""}
                                                onChange={(val) =>
                                                    setSectionComments((cur) => ({ ...cur, [sec.key]: val }))
                                                }
                                            />
                                        ))}
                                    </div>
                                </details>

                                {/* Chọn quyết định */}
                                <fieldset className="flex flex-col gap-2.5 border-t border-secondary pt-4">
                                    <legend className="text-sm font-semibold text-primary">Quyết định kiểm duyệt</legend>
                                    <div className="grid grid-cols-1 gap-2">
                                        {(["APPROVE", "REQUEST_CHANGES", "REJECT"] as const).map((opt) => {
                                            const meta = DECISION_META[opt];
                                            const Icon = meta.icon;
                                            const selected = decision === opt;
                                            return (
                                                <button
                                                    key={opt}
                                                    type="button"
                                                    aria-pressed={selected}
                                                    onClick={() => setDecision(opt)}
                                                    className={cx(
                                                        "flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                                                        selected
                                                            ? opt === "REJECT"
                                                                ? "border-error bg-error-primary/40 text-error-primary"
                                                                : opt === "REQUEST_CHANGES"
                                                                  ? "border-warning bg-warning-primary/40 text-warning-primary"
                                                                  : "border-brand bg-brand-primary_alt text-brand-secondary"
                                                            : "border-secondary bg-primary text-secondary hover:bg-primary_hover",
                                                    )}
                                                >
                                                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                                                    <span>{meta.label}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </fieldset>

                                {/* Lý do bắt buộc */}
                                <div className="flex flex-col gap-1.5">
                                    <TextArea
                                        label="Lý do quyết định *"
                                        placeholder={
                                            decision === "APPROVE"
                                                ? "Ví dụ: Đề bài rõ ràng, tiêu chí chấm minh bạch, phù hợp sinh viên."
                                                : decision === "REQUEST_CHANGES"
                                                  ? "Nêu rõ các mục doanh nghiệp cần chỉnh sửa trước khi gửi lại..."
                                                  : "Nêu rõ lý do từ chối bài toán..."
                                        }
                                        rows={4}
                                        value={reason}
                                        onChange={(val) => {
                                            setReason(val);
                                            if (reasonError) setReasonError(null);
                                        }}
                                        isInvalid={Boolean(reasonError)}
                                    />
                                    <div className="flex items-center justify-between gap-2">
                                        <FieldError message={reasonError} />
                                        <CharCounter value={reason} max={2000} className="ml-auto" />
                                    </div>
                                </div>

                                <Button
                                    color={decision === "REJECT" ? "primary-destructive" : "primary"}
                                    size="md"
                                    isLoading={submitting}
                                    onClick={handleRequestSubmit}
                                    className="w-full"
                                >
                                    Gửi quyết định: {DECISION_META[decision].short}
                                </Button>
                            </>
                        ) : (
                            <div className="flex items-center gap-2 rounded-lg bg-secondary p-3 text-sm text-secondary">
                                <Clock className="size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                <span>Trạng thái hiện tại không thể gửi quyết định mới.</span>
                            </div>
                        )}
                    </section>
                </aside>
            </div>

            <ConfirmDialog
                isOpen={confirmOpen}
                onOpenChange={setConfirmOpen}
                title={`Xác nhận: ${DECISION_META[decision].label}`}
                description={
                    <div className="flex flex-col gap-2">
                        <p>
                            Bạn sắp gửi quyết định <strong className="text-primary">{DECISION_META[decision].short}</strong> cho bài toán{" "}
                            <strong className="text-primary">{challenge.title}</strong>. Doanh nghiệp sẽ nhận được thông báo ngay lập tức.
                        </p>
                        <p className="rounded-lg bg-secondary p-2.5 text-xs text-secondary">Lý do: {reason.trim()}</p>
                    </div>
                }
                confirmLabel={DECISION_META[decision].label}
                destructive={decision === "REJECT"}
                onConfirm={handleConfirmReview}
            />
        </div>
    );
}

function InfoItem({ label, value }: { label: string; value: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-0.5">
            <dt className="text-xs font-medium text-tertiary">{label}</dt>
            <dd className="text-sm text-primary">{value}</dd>
        </div>
    );
}

function SanitizedSection({ title, html }: { title: string; html: string }) {
    return (
        <div className="flex flex-col gap-1.5 border-t border-secondary pt-4">
            <h3 className="text-sm font-semibold text-primary">{title}</h3>
            {html ? (
                <div
                    className="prose prose-sm max-w-none text-secondary [&_a]:text-brand-secondary [&_a]:underline [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5"
                    dangerouslySetInnerHTML={{ __html: html }}
                />
            ) : (
                <p className="text-sm text-tertiary">Chưa có nội dung.</p>
            )}
        </div>
    );
}
