"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    AlertCircle,
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    CheckCircle,
    Save01,
    Send01,
} from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { TextArea } from "@/components/base/textarea/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter, FormSection } from "@/components/shared/form-section";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { apiFetch, ApiError, describeError, type FieldErrors } from "@/components/shared/use-api";
import { formatDateTime } from "@/lib/datetime";
import type { ChallengeStatus, IpOwnership, WorkMode } from "@/modules/common/enums";
import { IP_LABEL, WORK_MODE_LABEL } from "@/modules/common/labels";
import { ChallengePreview } from "./challenge-preview";
import { CriteriaEditor } from "./criteria-editor";
import { MarkdownEditor } from "./markdown-editor";
import { SkillsSelector } from "./skills-selector";
import {
    BENEFIT_TYPE_OPTIONS,
    FIELD_OPTIONS,
    REVIEW_SECTION_LABELS,
    fromDateTimeLocalValue,
    type CatalogMajor,
    type CatalogSkill,
    type ChallengeFormDraft,
    type ChallengeReviewItem,
} from "./types";

interface StepDef {
    id: string;
    label: string;
    shortLabel: string;
    reviewSectionKey?: string;
    fields: string[];
}

const STEPS: StepDef[] = [
    {
        id: "info",
        label: "Thông tin tuyển dụng",
        shortLabel: "Thông tin",
        reviewSectionKey: "info",
        fields: ["title", "summary", "field", "position", "workMode", "location", "skills", "minGpa", "hoursPerWeek"],
    },
    {
        id: "problem",
        label: "Bài toán",
        shortLabel: "Bài toán",
        reviewSectionKey: "problem",
        fields: ["context", "problem", "requirements"],
    },
    {
        id: "deliverables",
        label: "Sản phẩm nộp",
        shortLabel: "Sản phẩm nộp",
        reviewSectionKey: "deliverables",
        fields: ["deliverables"],
    },
    {
        id: "criteria",
        label: "Tiêu chí chấm",
        shortLabel: "Tiêu chí",
        reviewSectionKey: "criteria",
        fields: ["criteria"],
    },
    {
        id: "timeline",
        label: "Mốc thời gian & Quy mô",
        shortLabel: "Thời gian",
        reviewSectionKey: "timeline",
        fields: ["opensAt", "applyDeadline", "workStartsAt", "submitDeadline", "candidateSlots", "positions", "estimatedHours"],
    },
    {
        id: "benefits",
        label: "Quyền lợi & Sở hữu",
        shortLabel: "Quyền lợi",
        reviewSectionKey: "benefits",
        fields: ["benefitType", "benefitMin", "benefitMax", "benefitsText", "ipOwnership", "ipTermsText"],
    },
    {
        id: "preview",
        label: "Xem trước & Gửi duyệt",
        shortLabel: "Xem trước",
        fields: [],
    },
];

const STUDENT_YEARS = [1, 2, 3, 4, 5];

export interface ChallengeWizardProps {
    mode: "create" | "edit";
    initialChallengeId?: string;
    initialStatus?: ChallengeStatus;
    initialDraft: ChallengeFormDraft;
    companyName: string;
    skillsCatalog: CatalogSkill[];
    majorsCatalog: CatalogMajor[];
    maxEstimatedHours: number;
    criteriaLocked?: boolean;
    hasApplications?: boolean;
    latestReview?: ChallengeReviewItem | null;
    clonedFromTitle?: string | null;
}

function buildPayload(draft: ChallengeFormDraft, includeCriteria: boolean): Record<string, unknown> {
    const toIntOrNull = (v: string): number | null => {
        const trimmed = v.trim();
        if (!trimmed) return null;
        const n = Math.trunc(Number(trimmed));
        return Number.isFinite(n) ? n : null;
    };
    const toFloatOrNull = (v: string): number | null => {
        const trimmed = v.trim();
        if (!trimmed) return null;
        const n = Number(trimmed);
        return Number.isFinite(n) ? n : null;
    };

    const payload: Record<string, unknown> = {
        title: draft.title.trim(),
        summary: draft.summary.trim(),
        field: draft.field.trim() || "Công nghệ thông tin",
        position: draft.position.trim(),
        workMode: draft.workMode,
        location: draft.location.trim(),
        context: draft.context,
        problem: draft.problem,
        requirements: draft.requirements,
        deliverables: draft.deliverables,
        benefitType: draft.benefitType.trim() || "Trợ cấp",
        benefitMin: toIntOrNull(draft.benefitMin),
        benefitMax: toIntOrNull(draft.benefitMax),
        benefitsText: draft.benefitsText,
        ipOwnership: draft.ipOwnership,
        ipTermsText: draft.ipTermsText,
        estimatedHours: toIntOrNull(draft.estimatedHours) ?? 8,
        candidateSlots: toIntOrNull(draft.candidateSlots) ?? 10,
        positions: toIntOrNull(draft.positions) ?? 1,
        opensAt: fromDateTimeLocalValue(draft.opensAt),
        applyDeadline: fromDateTimeLocalValue(draft.applyDeadline),
        workStartsAt: fromDateTimeLocalValue(draft.workStartsAt),
        submitDeadline: fromDateTimeLocalValue(draft.submitDeadline),
        gpaFilterEnabled: draft.gpaFilterEnabled,
        minGpa: draft.gpaFilterEnabled ? toFloatOrNull(draft.minGpa) : null,
        targetYears: draft.targetYears,
        targetMajorIds: draft.targetMajorIds,
        hoursPerWeek: toIntOrNull(draft.hoursPerWeek),
        skills: draft.skills,
    };

    if (includeCriteria) {
        payload.criteria = draft.criteria.map((c) => ({
            name: c.name.trim(),
            description: c.description.trim(),
            category: c.category.trim() || "Chung",
            weight: Number.isFinite(c.weight) ? Math.trunc(c.weight) : 0,
        }));
    }

    return payload;
}

export function ChallengeWizard({
    mode,
    initialChallengeId,
    initialStatus = "DRAFT",
    initialDraft,
    companyName,
    skillsCatalog,
    majorsCatalog,
    maxEstimatedHours,
    criteriaLocked = false,
    hasApplications = false,
    latestReview = null,
    clonedFromTitle = null,
}: ChallengeWizardProps) {
    const router = useRouter();
    const toast = useToast();

    const [challengeId, setChallengeId] = useState<string | null>(initialChallengeId ?? null);
    const [stepIndex, setStepIndex] = useState(0);
    const [draft, setDraft] = useState<ChallengeFormDraft>(initialDraft);
    const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
    const [formError, setFormError] = useState<string | null>(null);
    const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
    const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
    const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [restorableDraft, setRestorableDraft] = useState<{ draft: ChallengeFormDraft; savedAt: string } | null>(null);

    const isDirtyRef = useRef(false);
    const isLockedCriteria = criteriaLocked || hasApplications;
    const storageKey = `jobconnect:challenge-draft:${challengeId ?? "new"}`;

    // Kiểm tra bản nháp cục bộ trong localStorage khi mới mở
    useEffect(() => {
        if (clonedFromTitle) return;
        try {
            const raw = window.localStorage.getItem(storageKey);
            if (!raw) return;
            const parsed = JSON.parse(raw) as { draft?: ChallengeFormDraft; savedAt?: string };
            if (parsed.draft && parsed.savedAt && parsed.draft.title) {
                setRestorableDraft({ draft: parsed.draft, savedAt: parsed.savedAt });
            }
        } catch {
            // Bỏ qua nếu dữ liệu localStorage lỗi
        }
    }, [storageKey, clonedFromTitle]);

    const updateDraft = useCallback(<K extends keyof ChallengeFormDraft>(key: K, value: ChallengeFormDraft[K]) => {
        isDirtyRef.current = true;
        setDraft((prev) => ({ ...prev, [key]: value }));
        setFieldErrors((prev) => {
            if (!(key in prev)) return prev;
            const next = { ...prev };
            delete next[key as string];
            return next;
        });
    }, []);

    // Tự lưu localStorage mỗi khi draft thay đổi
    useEffect(() => {
        if (!isDirtyRef.current) return;
        const timer = window.setTimeout(() => {
            try {
                window.localStorage.setItem(
                    storageKey,
                    JSON.stringify({ draft, savedAt: new Date().toISOString() }),
                );
            } catch {
                // Bỏ qua lỗi quota localStorage
            }
        }, 500);
        return () => window.clearTimeout(timer);
    }, [draft, storageKey]);

    const persistDraftToServer = useCallback(
        async (opts: { silent?: boolean; forceCreate?: boolean } = {}): Promise<string | null> => {
            if (draft.title.trim().length < 8) {
                if (!opts.silent) {
                    setFieldErrors((prev) => ({ ...prev, title: "Tiêu đề tối thiểu 8 ký tự để lưu nháp" }));
                    setStepIndex(0);
                }
                return challengeId;
            }

            setSaveState("saving");
            setFormError(null);
            const payload = buildPayload(draft, !isLockedCriteria);

            try {
                let id = challengeId;
                if (id) {
                    await apiFetch(`/api/v1/challenges/${id}`, { method: "PATCH", body: payload });
                } else if (opts.forceCreate) {
                    const created = await apiFetch<{ id?: string; data?: { id: string } }>("/api/v1/challenges", {
                        method: "POST",
                        body: payload,
                    });
                    id = created.id ?? created.data?.id ?? null;
                    if (id) {
                        setChallengeId(id);
                        window.history.replaceState(null, "", `/company/challenges/${id}/edit`);
                    }
                } else {
                    setSaveState("idle");
                    return null;
                }

                isDirtyRef.current = false;
                const nowIso = new Date().toISOString();
                setLastSavedAt(nowIso);
                setSaveState("saved");
                try {
                    window.localStorage.removeItem(storageKey);
                    if (id) window.localStorage.removeItem(`jobconnect:challenge-draft:${id}`);
                } catch {
                    // ignore
                }
                if (!opts.silent) {
                    toast.success("Đã lưu bản nháp bài toán.");
                }
                return id;
            } catch (err) {
                setSaveState("error");
                if (err instanceof ApiError) {
                    if (Object.keys(err.fields).length > 0) {
                        setFieldErrors(err.fields);
                    }
                    if (!opts.silent) {
                        setFormError(describeError(err));
                        toast.error(err.message);
                    }
                } else if (!opts.silent) {
                    setFormError(describeError(err));
                    toast.error("Không lưu được bản nháp.");
                }
                return null;
            }
        },
        [challengeId, draft, isLockedCriteria, storageKey, toast],
    );

    // Tự động lưu lên server (PATCH) sau 2.5 giây khi đang sửa bài toán đã có id
    useEffect(() => {
        if (!challengeId || !isDirtyRef.current) return;
        if (draft.title.trim().length < 8) return;
        const timer = window.setTimeout(() => {
            void persistDraftToServer({ silent: true });
        }, 2500);
        return () => window.clearTimeout(timer);
    }, [challengeId, draft, persistDraftToServer]);

    const handleSubmitForReview = async () => {
        if (submitting) return;
        setSubmitting(true);
        setFormError(null);
        setFieldErrors({});
        try {
            const id = await persistDraftToServer({ silent: true, forceCreate: true });
            if (!id) {
                setSubmitting(false);
                return;
            }
            await apiFetch(`/api/v1/challenges/${id}/submit-review`, { method: "POST" });
            try {
                window.localStorage.removeItem(storageKey);
                window.localStorage.removeItem(`jobconnect:challenge-draft:${id}`);
            } catch {
                // ignore
            }
            toast.success("Đã gửi bài toán sang nhà trường chờ duyệt.");
            router.push(`/company/challenges/${id}`);
            router.refresh();
        } catch (err) {
            if (err instanceof ApiError) {
                setFormError(err.message);
                if (Object.keys(err.fields).length > 0) {
                    setFieldErrors(err.fields);
                    const firstErrStep = STEPS.findIndex((s) =>
                        s.fields.some((f) => f in err.fields),
                    );
                    if (firstErrStep >= 0) {
                        setStepIndex(firstErrStep);
                    }
                }
            } else {
                setFormError(describeError(err));
            }
            throw err;
        } finally {
            setSubmitting(false);
        }
    };

    const currentStep = STEPS[stepIndex]!;
    const estimatedHoursNum = Number(draft.estimatedHours);
    const hoursExceeded =
        draft.estimatedHours.trim() !== "" &&
        (!Number.isInteger(estimatedHoursNum) || estimatedHoursNum < 1 || estimatedHoursNum > maxEstimatedHours);

    const slotsNum = Number(draft.candidateSlots);
    const positionsNum = Number(draft.positions);
    const positionsExceeded =
        draft.candidateSlots.trim() !== "" &&
        draft.positions.trim() !== "" &&
        Number.isFinite(slotsNum) &&
        Number.isFinite(positionsNum) &&
        positionsNum > slotsNum;

    const currentSectionComment = useMemo(() => {
        if (!latestReview || initialStatus !== "CHANGES_REQUESTED" || !currentStep.reviewSectionKey) return null;
        return latestReview.sectionComments[currentStep.reviewSectionKey] ?? null;
    }, [latestReview, initialStatus, currentStep.reviewSectionKey]);

    const stepErrorCounts = useMemo(
        () =>
            STEPS.map((s) =>
                s.fields.reduce((acc, f) => (fieldErrors[f] ? acc + 1 : acc), 0),
            ),
        [fieldErrors],
    );

    const toggleTargetYear = (year: number, checked: boolean) => {
        const set = new Set(draft.targetYears);
        if (checked) set.add(year);
        else set.delete(year);
        updateDraft("targetYears", Array.from(set).sort((a, b) => a - b));
    };

    const toggleTargetMajor = (majorId: string, checked: boolean) => {
        const set = new Set(draft.targetMajorIds);
        if (checked) set.add(majorId);
        else set.delete(majorId);
        updateDraft("targetMajorIds", Array.from(set));
    };

    const goToStep = (next: number) => {
        if (next < 0 || next >= STEPS.length) return;
        if (challengeId && isDirtyRef.current && draft.title.trim().length >= 8) {
            void persistDraftToServer({ silent: true });
        }
        setStepIndex(next);
    };

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-3">
                <Link
                    href={challengeId ? `/company/challenges/${challengeId}` : "/company/challenges"}
                    className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-tertiary hover:text-brand-secondary"
                >
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    {challengeId ? "Quay lại trang quản lý bài toán" : "Danh sách bài toán"}
                </Link>

                <PageHeader
                    title={mode === "create" ? "Tạo bài toán tuyển dụng mới" : "Chỉnh sửa bài toán"}
                    badge={<StatusBadge kind="challenge" status={initialStatus} size="sm" />}
                    description={
                        clonedFromTitle
                            ? `Đang tạo bản sao từ “${clonedFromTitle}”. Hãy kiểm tra lại nội dung và đặt mốc thời gian mới.`
                            : "Hoàn thiện từng bước để đảm bảo đề bài rõ ràng, tiêu chí minh bạch và đủ điều kiện gửi nhà trường duyệt."
                    }
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            <span aria-live="polite" className="text-xs text-tertiary">
                                {saveState === "saving" && "Đang lưu nháp..."}
                                {saveState === "saved" && lastSavedAt && `Đã lưu lúc ${formatDateTime(lastSavedAt)}`}
                                {saveState === "error" && "Lưu nháp thất bại"}
                            </span>
                            <Button
                                type="button"
                                color="secondary"
                                size="md"
                                iconLeading={Save01}
                                isLoading={saveState === "saving"}
                                onClick={() => void persistDraftToServer({ forceCreate: true })}
                            >
                                Lưu nháp
                            </Button>
                        </div>
                    }
                />
            </div>

            {/* Banner khôi phục bản nháp cục bộ */}
            {restorableDraft && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-secondary bg-secondary_subtle px-4 py-3 text-sm">
                    <p className="text-secondary">
                        Tìm thấy bản nháp chưa gửi lưu trên trình duyệt lúc{" "}
                        <span className="font-medium text-primary">{formatDateTime(restorableDraft.savedAt)}</span>.
                    </p>
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            color="secondary"
                            size="sm"
                            onClick={() => {
                                setDraft(restorableDraft.draft);
                                isDirtyRef.current = true;
                                setRestorableDraft(null);
                                toast.info("Đã khôi phục bản nháp từ trình duyệt.");
                            }}
                        >
                            Khôi phục
                        </Button>
                        <Button
                            type="button"
                            color="tertiary"
                            size="sm"
                            onClick={() => {
                                try {
                                    window.localStorage.removeItem(storageKey);
                                } catch {
                                    // ignore
                                }
                                setRestorableDraft(null);
                            }}
                        >
                            Bỏ qua
                        </Button>
                    </div>
                </div>
            )}

            {/* Nhận xét yêu cầu chỉnh sửa từ nhà trường */}
            {initialStatus === "CHANGES_REQUESTED" && latestReview && (
                <section
                    aria-label="Yêu cầu chỉnh sửa từ nhà trường"
                    className="flex flex-col gap-3 rounded-xl border border-warning bg-warning-primary p-5"
                >
                    <div className="flex items-start gap-3">
                        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-fg-warning-primary" aria-hidden="true" />
                        <div className="flex min-w-0 flex-col gap-1">
                            <h2 className="text-md font-semibold text-primary">
                                Nhà trường yêu cầu chỉnh sửa trước khi duyệt
                            </h2>
                            <p className="text-sm text-secondary">{latestReview.reason}</p>
                            <p className="text-xs text-tertiary">
                                Nhận xét bởi {latestReview.reviewerName} lúc {formatDateTime(latestReview.createdAt)}
                            </p>
                        </div>
                    </div>

                    {Object.keys(latestReview.sectionComments).length > 0 && (
                        <dl className="grid grid-cols-1 gap-2 border-t border-secondary pt-3 sm:grid-cols-2">
                            {Object.entries(latestReview.sectionComments).map(([secKey, comment]) => (
                                <div key={secKey} className="rounded-lg bg-primary px-3 py-2 text-sm">
                                    <dt className="text-xs font-semibold text-primary">
                                        {REVIEW_SECTION_LABELS[secKey] ?? secKey}
                                    </dt>
                                    <dd className="mt-0.5 text-secondary">{comment}</dd>
                                </div>
                            ))}
                        </dl>
                    )}
                </section>
            )}

            {/* Thông báo lỗi tổng hợp nếu có */}
            {formError && (
                <div
                    role="alert"
                    className="flex items-start gap-3 rounded-xl border border-error_subtle bg-error-primary p-4 text-sm text-error-primary"
                >
                    <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                    <div className="flex flex-col gap-1">
                        <p className="font-semibold">{formError}</p>
                        {Object.keys(fieldErrors).length > 0 && (
                            <ul className="list-disc pl-4 text-xs">
                                {Object.entries(fieldErrors).map(([k, msg]) => (
                                    <li key={k}>{msg}</li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            )}

            {/* Thanh Stepper 7 bước */}
            <nav aria-label="Các bước tạo bài toán" className="rounded-xl border border-secondary bg-primary p-3">
                <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                    {STEPS.map((step, idx) => {
                        const isActive = idx === stepIndex;
                        const errCount = stepErrorCounts[idx] ?? 0;
                        const hasReviewNote =
                            initialStatus === "CHANGES_REQUESTED" &&
                            Boolean(step.reviewSectionKey && latestReview?.sectionComments[step.reviewSectionKey]);

                        return (
                            <li key={step.id}>
                                <button
                                    type="button"
                                    onClick={() => goToStep(idx)}
                                    aria-current={isActive ? "step" : undefined}
                                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                                        isActive
                                            ? "bg-brand-primary_alt font-semibold text-brand-secondary ring-1 ring-brand"
                                            : "text-secondary hover:bg-primary_hover hover:text-primary"
                                    }`}
                                >
                                    <span className="truncate">{step.shortLabel}</span>
                                    {errCount > 0 ? (
                                        <Badge size="sm" type="color" color="error">
                                            {errCount}
                                        </Badge>
                                    ) : hasReviewNote ? (
                                        <Badge size="sm" type="color" color="warning">
                                            !
                                        </Badge>
                                    ) : idx < stepIndex ? (
                                        <CheckCircle className="size-4 shrink-0 text-fg-success-primary" aria-hidden="true" />
                                    ) : null}
                                </button>
                            </li>
                        );
                    })}
                </ol>
            </nav>

            {/* Nhận xét riêng của bước hiện tại nếu có */}
            {currentSectionComment && (
                <div className="flex items-start gap-2.5 rounded-xl border border-warning bg-warning-primary px-4 py-3 text-sm">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-fg-warning-primary" aria-hidden="true" />
                    <p className="text-secondary">
                        <span className="font-semibold text-primary">Nhận xét nhà trường cho mục này: </span>
                        {currentSectionComment}
                    </p>
                </div>
            )}

            {/* Nội dung từng bước */}
            <div className="rounded-xl border border-secondary bg-primary px-6 py-2">
                {stepIndex === 0 && (
                    <div>
                        <FormSection
                            title="Thông tin cơ bản"
                            description="Đặt tiêu đề ngắn gọn, nêu rõ vị trí và trọng tâm bài toán."
                            example="Xây dựng API quản lý đơn hàng cho hệ thống thương mại điện tử"
                        >
                            <div className="flex flex-col gap-1.5">
                                <Input
                                    label="Tiêu đề bài toán"
                                    isRequired
                                    value={draft.title}
                                    onChange={(v) => updateDraft("title", v)}
                                    isInvalid={Boolean(fieldErrors.title)}
                                    placeholder="Nhập tiêu đề bài toán (tối thiểu 8 ký tự)"
                                />
                                <div className="flex items-center justify-between gap-2">
                                    <FieldError message={fieldErrors.title} />
                                    <CharCounter value={draft.title} max={160} className="ml-auto" />
                                </div>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <TextArea
                                    label="Tóm tắt ngắn"
                                    rows={3}
                                    value={draft.summary}
                                    onChange={(v) => updateDraft("summary", v)}
                                    isInvalid={Boolean(fieldErrors.summary)}
                                    placeholder="Tóm tắt 2–3 câu về bài toán và cơ hội nghề nghiệp để hiện trên thẻ danh sách..."
                                />
                                <div className="flex items-center justify-between gap-2">
                                    <FieldError message={fieldErrors.summary} />
                                    <CharCounter value={draft.summary} max={400} className="ml-auto" />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <NativeSelect
                                    label="Lĩnh vực"
                                    value={draft.field}
                                    onChange={(e) => updateDraft("field", e.target.value)}
                                    options={FIELD_OPTIONS.map((f) => ({ label: f, value: f }))}
                                />
                                <Input
                                    label="Vị trí tuyển dụng"
                                    value={draft.position}
                                    onChange={(v) => updateDraft("position", v)}
                                    placeholder="Ví dụ: Thực tập sinh Backend Node.js"
                                />
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <NativeSelect
                                    label="Hình thức làm việc"
                                    value={draft.workMode}
                                    onChange={(e) => updateDraft("workMode", e.target.value as WorkMode)}
                                    options={(["HYBRID", "ONSITE", "REMOTE"] as WorkMode[]).map((m) => ({
                                        label: WORK_MODE_LABEL[m],
                                        value: m,
                                    }))}
                                />
                                <Input
                                    label="Địa điểm"
                                    value={draft.location}
                                    onChange={(v) => updateDraft("location", v)}
                                    placeholder="Ví dụ: Hà Nội (Cầu Giấy) hoặc Từ xa"
                                />
                            </div>
                        </FormSection>

                        <FormSection
                            title="Kỹ năng yêu cầu"
                            description="Chọn kỹ năng bắt buộc (tối thiểu 1) và kỹ năng ưu tiên để hệ thống gợi ý ứng viên phù hợp."
                        >
                            <SkillsSelector
                                catalog={skillsCatalog}
                                value={draft.skills}
                                onChange={(next) => updateDraft("skills", next)}
                                error={fieldErrors.skills}
                            />
                        </FormSection>

                        <FormSection
                            title="Điều kiện ứng viên (tùy chọn)"
                            description="Lọc thêm theo điểm GPA, năm học, chuyên ngành hoặc số giờ cam kết mỗi tuần."
                        >
                            <div className="flex flex-col gap-4">
                                <div className="flex flex-wrap items-center gap-4">
                                    <Checkbox
                                        label="Áp dụng mức GPA tối thiểu"
                                        isSelected={draft.gpaFilterEnabled}
                                        onChange={(checked) => updateDraft("gpaFilterEnabled", checked)}
                                    />
                                    {draft.gpaFilterEnabled && (
                                        <div className="w-40">
                                            <Input
                                                label="GPA tối thiểu (thang 4)"
                                                type="number"
                                                value={draft.minGpa}
                                                onChange={(v) => updateDraft("minGpa", v)}
                                                placeholder="3.0"
                                                isInvalid={Boolean(fieldErrors.minGpa)}
                                            />
                                        </div>
                                    )}
                                </div>
                                <FieldError message={fieldErrors.minGpa} />

                                <div className="flex flex-col gap-2">
                                    <span className="text-sm font-medium text-secondary">Năm học ưu tiên</span>
                                    <div className="flex flex-wrap gap-4">
                                        {STUDENT_YEARS.map((y) => (
                                            <Checkbox
                                                key={y}
                                                label={`Năm ${y}`}
                                                isSelected={draft.targetYears.includes(y)}
                                                onChange={(checked) => toggleTargetYear(y, checked)}
                                            />
                                        ))}
                                    </div>
                                </div>

                                {majorsCatalog.length > 0 && (
                                    <div className="flex flex-col gap-2">
                                        <span className="text-sm font-medium text-secondary">
                                            Chuyên ngành ưu tiên (để trống nếu mở cho mọi ngành)
                                        </span>
                                        <div className="grid max-h-44 grid-cols-1 gap-2 overflow-y-auto rounded-lg border border-secondary p-3 sm:grid-cols-2">
                                            {majorsCatalog.map((m) => (
                                                <Checkbox
                                                    key={m.id}
                                                    label={`${m.name} (${m.code})`}
                                                    isSelected={draft.targetMajorIds.includes(m.id)}
                                                    onChange={(checked) => toggleTargetMajor(m.id, checked)}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                )}

                                <div className="max-w-xs">
                                    <Input
                                        label="Thời gian làm việc sau tuyển (giờ/tuần)"
                                        type="number"
                                        value={draft.hoursPerWeek}
                                        onChange={(v) => updateDraft("hoursPerWeek", v)}
                                        placeholder="Ví dụ: 20"
                                        hint="Dùng khi sinh viên đi thực tập/làm việc nếu được chọn."
                                    />
                                </div>
                            </div>
                        </FormSection>
                    </div>
                )}

                {stepIndex === 1 && (
                    <div>
                        <FormSection
                            title="Bối cảnh bài toán"
                            description="Giới thiệu ngắn gọn về sản phẩm, nhóm phát triển hoặc tình huống thực tế của doanh nghiệp."
                            example="Đội ngũ thương mại điện tử đang xử lý 50.000 đơn/ngày và cần cải thiện độ tin cậy khi thanh toán."
                        >
                            <MarkdownEditor
                                id="field-context"
                                label="Bối cảnh (tùy chọn)"
                                value={draft.context}
                                onChange={(v) => updateDraft("context", v)}
                                max={5000}
                                rows={5}
                                placeholder="Mô tả bối cảnh thực tế để sinh viên hiểu rõ mục đích bài toán..."
                                error={fieldErrors.context}
                            />
                        </FormSection>

                        <FormSection
                            title="Vấn đề cần giải quyết"
                            description="Mô tả cụ thể bài toán, dữ liệu đầu vào/đầu ra và mục tiêu cần đạt."
                            example="Thiết kế và cài đặt dịch vụ xử lý đơn hàng đảm bảo không tạo đơn trùng khi người dùng bấm thanh toán nhiều lần."
                        >
                            <MarkdownEditor
                                id="field-problem"
                                label="Mô tả vấn đề"
                                required
                                value={draft.problem}
                                onChange={(v) => updateDraft("problem", v)}
                                max={10000}
                                rows={8}
                                placeholder="Trình bày chi tiết yêu cầu bài toán..."
                                error={fieldErrors.problem}
                            />
                        </FormSection>

                        <FormSection
                            title="Yêu cầu kỹ thuật & Phạm vi"
                            description="Công nghệ khuyến nghị, ràng buộc về hiệu năng, bảo mật hoặc phạm vi không cần làm."
                            example="Sử dụng TypeScript + PostgreSQL; không yêu cầu triển khai lên cloud."
                        >
                            <MarkdownEditor
                                id="field-requirements"
                                label="Yêu cầu kỹ thuật (tùy chọn)"
                                value={draft.requirements}
                                onChange={(v) => updateDraft("requirements", v)}
                                max={5000}
                                rows={6}
                                placeholder="Liệt kê công nghệ, ràng buộc kỹ thuật hoặc giới hạn phạm vi..."
                                error={fieldErrors.requirements}
                            />
                        </FormSection>
                    </div>
                )}

                {stepIndex === 2 && (
                    <div>
                        <FormSection
                            title="Sản phẩm sinh viên cần nộp"
                            description="Nêu rõ định dạng tệp, liên kết mã nguồn, báo cáo hoặc video demo mà sinh viên phải nộp."
                            example="- Link repository Git kèm README hướng dẫn chạy\n- File PDF báo cáo kiến trúc (tối đa 5 trang)\n- Video demo 3 phút"
                        >
                            <MarkdownEditor
                                id="field-deliverables"
                                label="Danh mục sản phẩm cần nộp"
                                required
                                value={draft.deliverables}
                                onChange={(v) => updateDraft("deliverables", v)}
                                max={5000}
                                rows={8}
                                placeholder="Liệt kê cụ thể các đầu mục sinh viên cần nộp trước hạn..."
                                error={fieldErrors.deliverables}
                            />
                        </FormSection>
                    </div>
                )}

                {stepIndex === 3 && (
                    <div>
                        <FormSection
                            title="Bảng tiêu chí chấm điểm"
                            description="Cần từ 3 đến 8 tiêu chí với tổng trọng số đúng bằng 100%. Sau khi nhà trường duyệt, tiêu chí sẽ bị khóa để đảm bảo công bằng cho sinh viên."
                        >
                            <CriteriaEditor
                                criteria={draft.criteria}
                                onChange={(next) => updateDraft("criteria", next)}
                                locked={isLockedCriteria}
                                lockReason={
                                    hasApplications
                                        ? "Bài toán đã có sinh viên ứng tuyển nên không thể thay đổi tiêu chí chấm điểm."
                                        : undefined
                                }
                                error={fieldErrors.criteria}
                            />
                        </FormSection>
                    </div>
                )}

                {stepIndex === 4 && (
                    <div>
                        <FormSection
                            title="Mốc thời gian"
                            description="Tất cả mốc thời gian theo múi giờ Việt Nam (UTC+7). Thứ tự bắt buộc: Mở đơn < Hạn ứng tuyển ≤ Bắt đầu làm bài < Hạn nộp bài."
                        >
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div className="flex flex-col gap-1.5">
                                    <Input
                                        label="Thời điểm mở nhận đơn"
                                        type="datetime-local"
                                        isRequired
                                        value={draft.opensAt}
                                        onChange={(v) => updateDraft("opensAt", v)}
                                        isInvalid={Boolean(fieldErrors.opensAt)}
                                    />
                                    <FieldError message={fieldErrors.opensAt} />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Input
                                        label="Hạn nộp đơn ứng tuyển"
                                        type="datetime-local"
                                        isRequired
                                        value={draft.applyDeadline}
                                        onChange={(v) => updateDraft("applyDeadline", v)}
                                        isInvalid={Boolean(fieldErrors.applyDeadline)}
                                    />
                                    <FieldError message={fieldErrors.applyDeadline} />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Input
                                        label="Bắt đầu vòng làm bài"
                                        type="datetime-local"
                                        isRequired
                                        value={draft.workStartsAt}
                                        onChange={(v) => updateDraft("workStartsAt", v)}
                                        isInvalid={Boolean(fieldErrors.workStartsAt)}
                                        hint="Khoảng thời gian giữa hạn ứng tuyển và lúc làm bài dùng để sàng lọc hồ sơ."
                                    />
                                    <FieldError message={fieldErrors.workStartsAt} />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Input
                                        label="Hạn nộp bài làm"
                                        type="datetime-local"
                                        isRequired
                                        value={draft.submitDeadline}
                                        onChange={(v) => updateDraft("submitDeadline", v)}
                                        isInvalid={Boolean(fieldErrors.submitDeadline)}
                                        hint="Phải cách thời điểm bắt đầu làm bài ít nhất bằng số giờ ước tính."
                                    />
                                    <FieldError message={fieldErrors.submitDeadline} />
                                </div>
                            </div>
                        </FormSection>

                        <FormSection
                            title="Quy mô & Khối lượng làm bài"
                            description={`Số giờ ước tính tối đa theo quy định của nhà trường là ${maxEstimatedHours} giờ để bảo vệ sinh viên khỏi bài toán quá tải.`}
                        >
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                <div className="flex flex-col gap-1.5">
                                    <Input
                                        label="Số suất làm bài"
                                        type="number"
                                        isRequired
                                        value={draft.candidateSlots}
                                        onChange={(v) => updateDraft("candidateSlots", v)}
                                        isInvalid={Boolean(fieldErrors.candidateSlots)}
                                        hint="Số ứng viên tối đa được chọn vào vòng làm bài."
                                    />
                                    <FieldError message={fieldErrors.candidateSlots} />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Input
                                        label="Số vị trí tuyển"
                                        type="number"
                                        isRequired
                                        value={draft.positions}
                                        onChange={(v) => updateDraft("positions", v)}
                                        isInvalid={Boolean(fieldErrors.positions) || positionsExceeded}
                                        hint="Không được vượt quá số suất làm bài."
                                    />
                                    <FieldError
                                        message={
                                            fieldErrors.positions ??
                                            (positionsExceeded ? "Số vị trí tuyển không được lớn hơn số suất làm bài." : null)
                                        }
                                    />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Input
                                        label={`Số giờ ước tính (tối đa ${maxEstimatedHours} giờ)`}
                                        type="number"
                                        isRequired
                                        value={draft.estimatedHours}
                                        onChange={(v) => updateDraft("estimatedHours", v)}
                                        isInvalid={Boolean(fieldErrors.estimatedHours) || hoursExceeded}
                                    />
                                    <FieldError
                                        message={
                                            fieldErrors.estimatedHours ??
                                            (hoursExceeded
                                                ? `Số giờ ước tính phải là số nguyên từ 1 đến ${maxEstimatedHours} giờ theo quy định nhà trường.`
                                                : null)
                                        }
                                    />
                                </div>
                            </div>
                        </FormSection>
                    </div>
                )}

                {stepIndex === 5 && (
                    <div>
                        <FormSection
                            title="Quyền lợi cho sinh viên"
                            description="Công khai rõ mức trợ cấp/lương dự kiến và quyền lợi bổ sung khi được tuyển."
                        >
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                <NativeSelect
                                    label="Hình thức quyền lợi"
                                    value={draft.benefitType}
                                    onChange={(e) => updateDraft("benefitType", e.target.value)}
                                    options={BENEFIT_TYPE_OPTIONS.map((b) => ({ label: b, value: b }))}
                                />
                                <div className="flex flex-col gap-1.5">
                                    <Input
                                        label="Mức tối thiểu (VNĐ)"
                                        type="number"
                                        value={draft.benefitMin}
                                        onChange={(v) => updateDraft("benefitMin", v)}
                                        isInvalid={Boolean(fieldErrors.benefitMin)}
                                        placeholder="Ví dụ: 5000000"
                                    />
                                    <FieldError message={fieldErrors.benefitMin} />
                                </div>
                                <div className="flex flex-col gap-1.5">
                                    <Input
                                        label="Mức tối đa (VNĐ)"
                                        type="number"
                                        value={draft.benefitMax}
                                        onChange={(v) => updateDraft("benefitMax", v)}
                                        isInvalid={Boolean(fieldErrors.benefitMax)}
                                        placeholder="Ví dụ: 8000000"
                                    />
                                    <FieldError message={fieldErrors.benefitMax} />
                                </div>
                            </div>

                            <MarkdownEditor
                                id="field-benefits-text"
                                label="Chi tiết quyền lợi khác (tùy chọn)"
                                value={draft.benefitsText}
                                onChange={(v) => updateDraft("benefitsText", v)}
                                max={3000}
                                rows={4}
                                placeholder="Ví dụ: Có mentor hướng dẫn 1-1, hỗ trợ chứng nhận thực tập, cơ hội trở thành nhân viên chính thức..."
                                error={fieldErrors.benefitsText}
                            />
                        </FormSection>

                        <FormSection
                            title="Quyền sở hữu bài làm (IP)"
                            description="Mặc định quyền sở hữu bài làm thuộc về sinh viên. Nếu doanh nghiệp muốn sở hữu hoặc đồng sở hữu, bắt buộc nêu rõ điều khoản minh bạch để sinh viên đồng ý trước khi ứng tuyển."
                        >
                            <NativeSelect
                                label="Quyền sở hữu bài làm"
                                value={draft.ipOwnership}
                                onChange={(e) => updateDraft("ipOwnership", e.target.value as IpOwnership)}
                                options={(["STUDENT", "SHARED", "COMPANY"] as IpOwnership[]).map((k) => ({
                                    label: IP_LABEL[k],
                                    value: k,
                                }))}
                            />

                            <MarkdownEditor
                                id="field-ip-terms"
                                label={
                                    draft.ipOwnership === "STUDENT"
                                        ? "Điều khoản bổ sung về sở hữu bài làm (tùy chọn)"
                                        : "Điều khoản sở hữu trí tuệ (bắt buộc)"
                                }
                                required={draft.ipOwnership !== "STUDENT"}
                                value={draft.ipTermsText}
                                onChange={(v) => updateDraft("ipTermsText", v)}
                                max={5000}
                                rows={5}
                                placeholder={
                                    draft.ipOwnership === "STUDENT"
                                        ? "Sinh viên giữ toàn quyền sở hữu mã nguồn và báo cáo bài làm, được phép đưa vào portfolio cá nhân."
                                        : "Ghi rõ phạm vi sử dụng bài làm của doanh nghiệp, mức thù lao hoặc điều kiện chuyển giao quyền sở hữu..."
                                }
                                error={fieldErrors.ipTermsText}
                            />
                        </FormSection>
                    </div>
                )}

                {stepIndex === 6 && (
                    <div className="py-6">
                        <ChallengePreview
                            draft={draft}
                            companyName={companyName}
                            status={initialStatus}
                            skillsCatalog={skillsCatalog}
                            maxEstimatedHours={maxEstimatedHours}
                            criteriaLocked={isLockedCriteria}
                            onJumpToStep={goToStep}
                        />
                    </div>
                )}
            </div>

            {/* Thanh điều hướng dưới cùng */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-secondary bg-primary px-5 py-4">
                <Button
                    type="button"
                    color="secondary"
                    size="md"
                    iconLeading={ArrowLeft}
                    isDisabled={stepIndex === 0}
                    onClick={() => goToStep(stepIndex - 1)}
                >
                    Quay lại
                </Button>

                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        color="secondary"
                        size="md"
                        iconLeading={Save01}
                        isLoading={saveState === "saving"}
                        onClick={() => void persistDraftToServer({ forceCreate: true })}
                    >
                        Lưu nháp
                    </Button>

                    {stepIndex < STEPS.length - 1 ? (
                        <Button
                            type="button"
                            color="primary"
                            size="md"
                            iconTrailing={ArrowRight}
                            onClick={() => goToStep(stepIndex + 1)}
                        >
                            Tiếp tục: {STEPS[stepIndex + 1]!.shortLabel}
                        </Button>
                    ) : (
                        <Button
                            type="button"
                            color="primary"
                            size="md"
                            iconLeading={Send01}
                            isLoading={submitting}
                            onClick={() => setConfirmSubmitOpen(true)}
                        >
                            Gửi nhà trường duyệt
                        </Button>
                    )}
                </div>
            </div>

            <ConfirmDialog
                isOpen={confirmSubmitOpen}
                onOpenChange={setConfirmSubmitOpen}
                title="Gửi bài toán để nhà trường duyệt"
                description="Hệ thống sẽ lưu thay đổi mới nhất, kiểm tra toàn bộ điều kiện hợp lệ và gửi thông báo tới cán bộ nhà trường. Sau khi nhà trường duyệt, tiêu chí chấm điểm sẽ bị khóa."
                confirmLabel="Xác nhận gửi duyệt"
                onConfirm={handleSubmitForReview}
            />
        </div>
    );
}
