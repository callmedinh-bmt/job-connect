"use client";

import { useMemo } from "react";
import {
    AlertCircle,
    Briefcase01,
    Building07,
    CheckCircle,
    Clock,
    MarkerPin01,
    ShieldTick,
    Users01,
} from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { CriteriaTable } from "@/components/challenge/criteria-table";
import { formatBenefitRange, type ChallengeCriterionItem } from "@/components/challenge/types";
import { StatusBadge } from "@/components/shared/status-badge";
import { Timeline, type TimelineItem } from "@/components/shared/timeline";
import { formatDate } from "@/lib/datetime";
import type { ChallengeStatus } from "@/modules/common/enums";
import { IP_LABEL, WORK_MODE_LABEL } from "@/modules/common/labels";
import {
    fromDateTimeLocalValue,
    renderSafeMarkdownPreview,
    type CatalogSkill,
    type ChallengeFormDraft,
} from "./types";

export interface ChallengePreviewProps {
    draft: ChallengeFormDraft;
    companyName: string;
    status: ChallengeStatus;
    skillsCatalog: CatalogSkill[];
    maxEstimatedHours: number;
    criteriaLocked: boolean;
    onJumpToStep: (stepIndex: number) => void;
}

interface CheckItem {
    id: string;
    label: string;
    ok: boolean;
    detail?: string;
    stepIndex: number;
}

export function ChallengePreview({
    draft,
    companyName,
    status,
    skillsCatalog,
    maxEstimatedHours,
    criteriaLocked,
    onJumpToStep,
}: ChallengePreviewProps) {
    const skillMap = useMemo(() => new Map(skillsCatalog.map((s) => [s.id, s])), [skillsCatalog]);

    const contextHtml = useMemo(() => renderSafeMarkdownPreview(draft.context), [draft.context]);
    const problemHtml = useMemo(() => renderSafeMarkdownPreview(draft.problem), [draft.problem]);
    const requirementsHtml = useMemo(() => renderSafeMarkdownPreview(draft.requirements), [draft.requirements]);
    const deliverablesHtml = useMemo(() => renderSafeMarkdownPreview(draft.deliverables), [draft.deliverables]);
    const benefitsHtml = useMemo(() => renderSafeMarkdownPreview(draft.benefitsText), [draft.benefitsText]);
    const ipTermsHtml = useMemo(() => renderSafeMarkdownPreview(draft.ipTermsText), [draft.ipTermsText]);

    const criteriaItems: ChallengeCriterionItem[] = useMemo(
        () =>
            draft.criteria.map((c, idx) => ({
                id: c.id,
                position: idx + 1,
                name: c.name || `Tiêu chí ${idx + 1}`,
                description: c.description,
                category: c.category || "Chung",
                weight: c.weight,
            })),
        [draft.criteria],
    );

    const opensIso = fromDateTimeLocalValue(draft.opensAt);
    const applyIso = fromDateTimeLocalValue(draft.applyDeadline);
    const workIso = fromDateTimeLocalValue(draft.workStartsAt);
    const submitIso = fromDateTimeLocalValue(draft.submitDeadline);

    const timelineItems: TimelineItem[] = useMemo(() => {
        const items: TimelineItem[] = [];
        if (opensIso) items.push({ id: "opens", title: "Mở nhận đơn", at: opensIso });
        if (applyIso) items.push({ id: "apply", title: "Hạn nộp đơn ứng tuyển", at: applyIso });
        if (workIso) items.push({ id: "work", title: "Bắt đầu làm bài", at: workIso });
        if (submitIso) items.push({ id: "submit", title: "Hạn nộp bài làm", at: submitIso });
        return items;
    }, [opensIso, applyIso, workIso, submitIso]);

    // Kiểm tra điều kiện gửi duyệt (quy tắc 2, 3, 4)
    const checks: CheckItem[] = useMemo(() => {
        const totalWeight = draft.criteria.reduce((s, c) => s + (Number.isFinite(c.weight) ? c.weight : 0), 0);
        const criteriaOk =
            draft.criteria.length >= 3 &&
            draft.criteria.length <= 8 &&
            totalWeight === 100 &&
            draft.criteria.every((c) => c.name.trim().length >= 2 && Number.isInteger(c.weight) && c.weight >= 1);

        const hours = Number(draft.estimatedHours);
        const slots = Number(draft.candidateSlots);
        const positions = Number(draft.positions);
        const hoursOk = Number.isInteger(hours) && hours >= 1 && hours <= maxEstimatedHours;
        const slotsOk = Number.isInteger(slots) && slots >= 1 && Number.isInteger(positions) && positions >= 1 && positions <= slots;

        let timelineOk = Boolean(opensIso && applyIso && workIso && submitIso);
        let timelineDetail = "Cần đủ 4 mốc: mở đơn, hạn ứng tuyển, bắt đầu làm bài, hạn nộp bài.";
        if (opensIso && applyIso && workIso && submitIso) {
            const o = Date.parse(opensIso);
            const a = Date.parse(applyIso);
            const w = Date.parse(workIso);
            const s = Date.parse(submitIso);
            if (o >= a) {
                timelineOk = false;
                timelineDetail = "Hạn ứng tuyển phải sau thời điểm mở nhận đơn.";
            } else if (a > w) {
                timelineOk = false;
                timelineDetail = "Thời điểm bắt đầu làm bài không được trước hạn ứng tuyển.";
            } else if (w >= s) {
                timelineOk = false;
                timelineDetail = "Hạn nộp bài phải sau thời điểm bắt đầu làm bài.";
            } else if (hoursOk && s - w < hours * 3_600_000) {
                timelineOk = false;
                timelineDetail = `Hạn nộp bài phải cách thời điểm bắt đầu ít nhất ${hours} giờ.`;
            }
        }

        const ipOk = draft.ipOwnership === "STUDENT" || draft.ipTermsText.trim().length > 0;
        const benefitMin = draft.benefitMin.trim() ? Number(draft.benefitMin) : null;
        const benefitMax = draft.benefitMax.trim() ? Number(draft.benefitMax) : null;
        const benefitOk = benefitMin == null || benefitMax == null || benefitMin <= benefitMax;

        return [
            {
                id: "title-skills",
                label: "Tiêu đề (≥ 8 ký tự) và ít nhất 1 kỹ năng bắt buộc",
                ok: draft.title.trim().length >= 8 && draft.skills.some((s) => s.kind === "REQUIRED"),
                stepIndex: 0,
            },
            {
                id: "problem",
                label: "Mô tả vấn đề cần giải quyết",
                ok: draft.problem.trim().length > 0,
                stepIndex: 1,
            },
            {
                id: "deliverables",
                label: "Sản phẩm cần nộp",
                ok: draft.deliverables.trim().length > 0,
                stepIndex: 2,
            },
            {
                id: "criteria",
                label: "3–8 tiêu chí chấm điểm, tổng trọng số đúng 100%",
                ok: criteriaOk,
                detail: criteriaOk ? undefined : `Hiện có ${draft.criteria.length} tiêu chí, tổng ${totalWeight}%.`,
                stepIndex: 3,
            },
            {
                id: "timeline",
                label: "Đủ 4 mốc thời gian hợp lệ, số suất, số vị trí và số giờ ước tính",
                ok: timelineOk && hoursOk && slotsOk,
                detail: !hoursOk
                    ? `Số giờ ước tính phải từ 1 đến ${maxEstimatedHours} giờ.`
                    : !slotsOk
                      ? "Số vị trí phải ≥ 1 và không vượt quá số suất làm bài."
                      : !timelineOk
                        ? timelineDetail
                        : undefined,
                stepIndex: 4,
            },
            {
                id: "benefits-ip",
                label: "Quyền lợi hợp lệ & Điều khoản sở hữu bài làm",
                ok: ipOk && benefitOk,
                detail: !ipOk
                    ? "Cần ghi rõ điều khoản sở hữu trí tuệ khi quyền sở hữu không thuộc sinh viên."
                    : !benefitOk
                      ? "Mức quyền lợi tối thiểu không được lớn hơn mức tối đa."
                      : undefined,
                stepIndex: 5,
            },
        ];
    }, [draft, maxEstimatedHours, opensIso, applyIso, workIso, submitIso]);

    const allPassed = checks.every((c) => c.ok);
    const requiredSkills = draft.skills.filter((s) => s.kind === "REQUIRED");
    const preferredSkills = draft.skills.filter((s) => s.kind === "PREFERRED");
    const benefitMinNum = draft.benefitMin.trim() ? Number(draft.benefitMin) : null;
    const benefitMaxNum = draft.benefitMax.trim() ? Number(draft.benefitMax) : null;

    return (
        <div className="flex flex-col gap-6">
            {/* Bảng kiểm điều kiện gửi duyệt */}
            <section
                aria-label="Kiểm tra điều kiện gửi duyệt"
                className="rounded-xl border border-secondary bg-primary p-5"
            >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-secondary pb-3">
                    <div>
                        <h2 className="text-md font-semibold text-primary">Kiểm tra trước khi gửi duyệt</h2>
                        <p className="text-sm text-tertiary">
                            {allPassed
                                ? "Tất cả điều kiện đã đạt. Bạn có thể gửi bài toán để nhà trường xem xét."
                                : "Một số mục chưa đạt điều kiện gửi duyệt. Nhấn vào mục tương ứng để chỉnh sửa nhanh."}
                        </p>
                    </div>
                    <Badge size="sm" type="color" color={allPassed ? "success" : "warning"}>
                        {checks.filter((c) => c.ok).length}/{checks.length} mục đạt
                    </Badge>
                </div>

                <ul className="mt-3 divide-y divide-secondary">
                    {checks.map((item) => (
                        <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                            <div className="flex items-start gap-2.5">
                                {item.ok ? (
                                    <CheckCircle className="mt-0.5 size-4 shrink-0 text-fg-success-primary" aria-hidden="true" />
                                ) : (
                                    <AlertCircle className="mt-0.5 size-4 shrink-0 text-fg-error-primary" aria-hidden="true" />
                                )}
                                <div>
                                    <p className={item.ok ? "text-primary" : "font-medium text-error-primary"}>
                                        {item.label}
                                    </p>
                                    {item.detail && <p className="text-xs text-tertiary">{item.detail}</p>}
                                </div>
                            </div>
                            {!item.ok && (
                                <Button
                                    type="button"
                                    color="tertiary"
                                    size="sm"
                                    onClick={() => onJumpToStep(item.stepIndex)}
                                >
                                    Sửa ngay
                                </Button>
                            )}
                        </li>
                    ))}
                </ul>
            </section>

            {/* Bản xem trước giống trang công khai */}
            <div className="flex flex-col gap-4 rounded-xl border border-secondary bg-secondary_subtle p-5">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-primary">
                        Xem trước trang bài toán công khai (góc nhìn sinh viên)
                    </h2>
                    <Badge size="sm" type="color" color="gray">
                        Bản xem trước
                    </Badge>
                </div>

                <div className="flex flex-col gap-5 rounded-xl border border-secondary bg-primary p-6">
                    <div className="flex flex-col gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge kind="challenge" status={status} size="sm" />
                            <Badge size="sm" type="color" color="gray">
                                {draft.field || "Chưa chọn lĩnh vực"}
                            </Badge>
                            {draft.position && (
                                <span className="text-xs text-tertiary">Vị trí: {draft.position}</span>
                            )}
                        </div>
                        <h3 className="text-xl font-semibold text-primary sm:text-2xl">
                            {draft.title.trim() || "Chưa nhập tiêu đề bài toán"}
                        </h3>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-secondary">
                            <span className="inline-flex items-center gap-1.5 font-medium text-primary">
                                <Building07 className="size-4 text-fg-quaternary" aria-hidden="true" />
                                {companyName}
                            </span>
                            <span className="inline-flex items-center gap-1 text-tertiary">
                                <Briefcase01 className="size-4 text-fg-quaternary" aria-hidden="true" />
                                {WORK_MODE_LABEL[draft.workMode]}
                            </span>
                            {draft.location && (
                                <span className="inline-flex items-center gap-1 text-tertiary">
                                    <MarkerPin01 className="size-4 text-fg-quaternary" aria-hidden="true" />
                                    {draft.location}
                                </span>
                            )}
                        </div>
                        {draft.summary && <p className="max-w-3xl text-sm text-secondary">{draft.summary}</p>}
                    </div>

                    <dl className="grid grid-cols-2 gap-4 border-y border-secondary py-4 text-sm sm:grid-cols-4">
                        <div>
                            <dt className="text-xs text-tertiary">Quyền lợi</dt>
                            <dd className="mt-0.5 font-semibold text-primary">
                                {formatBenefitRange(draft.benefitType, benefitMinNum, benefitMaxNum)}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-xs text-tertiary">Tuyển dụng & Suất</dt>
                            <dd className="tabular mt-0.5 flex items-center gap-1.5 font-semibold text-primary">
                                <Users01 className="size-4 text-fg-quaternary" aria-hidden="true" />
                                {draft.positions || "—"} vị trí · {draft.candidateSlots || "—"} suất
                            </dd>
                        </div>
                        <div>
                            <dt className="text-xs text-tertiary">Khối lượng ước tính</dt>
                            <dd className="tabular mt-0.5 flex items-center gap-1.5 font-semibold text-primary">
                                <Clock className="size-4 text-fg-quaternary" aria-hidden="true" />
                                {draft.estimatedHours || "—"} giờ
                            </dd>
                        </div>
                        <div>
                            <dt className="text-xs text-tertiary">Hạn ứng tuyển</dt>
                            <dd className="tabular mt-0.5 font-semibold text-primary">
                                {applyIso ? formatDate(applyIso) : "Chưa đặt"}
                            </dd>
                        </div>
                    </dl>

                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                        <div className="flex flex-col gap-5 lg:col-span-8">
                            {contextHtml && (
                                <div>
                                    <h4 className="text-base font-semibold text-primary">Bối cảnh</h4>
                                    <div
                                        className="prose prose-sm mt-2 max-w-none text-secondary"
                                        dangerouslySetInnerHTML={{ __html: contextHtml }}
                                    />
                                </div>
                            )}

                            <div>
                                <h4 className="text-base font-semibold text-primary">Đề bài & Vấn đề cần giải quyết</h4>
                                {problemHtml ? (
                                    <div
                                        className="prose prose-sm mt-2 max-w-none text-secondary"
                                        dangerouslySetInnerHTML={{ __html: problemHtml }}
                                    />
                                ) : (
                                    <p className="mt-1 text-sm text-tertiary">Chưa có mô tả vấn đề.</p>
                                )}
                            </div>

                            {requirementsHtml && (
                                <div>
                                    <h4 className="text-base font-semibold text-primary">Yêu cầu kỹ thuật & Phạm vi</h4>
                                    <div
                                        className="prose prose-sm mt-2 max-w-none text-secondary"
                                        dangerouslySetInnerHTML={{ __html: requirementsHtml }}
                                    />
                                </div>
                            )}

                            <div>
                                <h4 className="text-base font-semibold text-primary">Sản phẩm cần nộp</h4>
                                {deliverablesHtml ? (
                                    <div
                                        className="prose prose-sm mt-2 max-w-none text-secondary"
                                        dangerouslySetInnerHTML={{ __html: deliverablesHtml }}
                                    />
                                ) : (
                                    <p className="mt-1 text-sm text-tertiary">Chưa mô tả sản phẩm nộp.</p>
                                )}
                            </div>

                            {draft.skills.length > 0 && (
                                <div>
                                    <h4 className="mb-2 text-base font-semibold text-primary">Kỹ năng liên quan</h4>
                                    <div className="flex flex-wrap gap-2">
                                        {requiredSkills.map((sk) => (
                                            <Badge key={sk.skillId} size="md" type="color" color="brand">
                                                {skillMap.get(sk.skillId)?.name ?? sk.skillId} · Mức {sk.level}/5
                                            </Badge>
                                        ))}
                                        {preferredSkills.map((sk) => (
                                            <Badge key={sk.skillId} size="md" type="color" color="gray">
                                                {skillMap.get(sk.skillId)?.name ?? sk.skillId} · Mức {sk.level}/5
                                            </Badge>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div>
                                <h4 className="mb-2 text-base font-semibold text-primary">Tiêu chí chấm điểm & Trọng số</h4>
                                <CriteriaTable criteria={criteriaItems} locked={criteriaLocked} />
                            </div>

                            <div className="border-t border-secondary pt-4">
                                <h4 className="flex items-center gap-1.5 text-base font-semibold text-primary">
                                    <ShieldTick className="size-4 text-brand-secondary" aria-hidden="true" />
                                    Quyền lợi & Điều khoản sở hữu: {IP_LABEL[draft.ipOwnership]}
                                </h4>
                                {benefitsHtml && (
                                    <div
                                        className="prose prose-sm mt-2 max-w-none text-secondary"
                                        dangerouslySetInnerHTML={{ __html: benefitsHtml }}
                                    />
                                )}
                                {ipTermsHtml ? (
                                    <div
                                        className="prose prose-sm mt-2 max-w-none text-secondary"
                                        dangerouslySetInnerHTML={{ __html: ipTermsHtml }}
                                    />
                                ) : (
                                    <p className="mt-1.5 text-sm text-secondary">
                                        Theo mặc định của nền tảng, bài làm thuộc quyền sở hữu của sinh viên.
                                    </p>
                                )}
                            </div>
                        </div>

                        <aside className="lg:col-span-4">
                            <div className="rounded-xl border border-secondary bg-secondary_subtle p-4">
                                <h4 className="mb-3 text-sm font-semibold text-primary">Mốc thời gian</h4>
                                <Timeline items={timelineItems} label="Mốc thời gian xem trước" />
                            </div>
                        </aside>
                    </div>
                </div>
            </div>
        </div>
    );
}
