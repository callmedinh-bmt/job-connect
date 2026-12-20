"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
    AlertCircle,
    AlertTriangle,
    CheckCircle,
    Code02,
    Download01,
    File06,
    Globe02,
    LinkExternal01,
    PlayCircle,
    Save01,
} from "@untitledui/icons";
import { Badge, BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Slider } from "@/components/base/slider/slider";
import { TextArea } from "@/components/base/textarea/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter } from "@/components/shared/form-section";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import { aggregateScores, isValidScore, type CriterionDef, type ScoreEntry } from "@/modules/grading/scoring";
import { ChallengeSubnav } from "./challenge-subnav";
import { formatFileSize, isSafeHttpsUrl, type GradingWorkspaceData, type SubmissionVersionItem } from "./types";

interface DraftEntry {
    scoreInput: string;
    scoreValue: number | null;
    comment: string;
}

type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";

const FILE_KIND_LABEL: Record<string, string> = {
    REPORT: "Báo cáo",
    SOURCE: "Mã nguồn",
    OTHER: "Tệp khác",
};

function parseScoreString(raw: string): { value: number | null; error: string | null } {
    const trimmed = raw.trim().replace(",", ".");
    if (!trimmed) return { value: null, error: null };
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return { value: null, error: "Vui lòng nhập số hợp lệ" };
    if (num < 0 || num > 10) return { value: null, error: "Điểm phải nằm trong khoảng 0 đến 10" };
    if (!isValidScore(num)) return { value: null, error: "Điểm phải theo bước 0,5 (ví dụ: 7,5 hoặc 8)" };
    return { value: num, error: null };
}

function buildInitialDraft(data: GradingWorkspaceData): Record<string, DraftEntry> {
    const byId = new Map(data.myScores.map((s) => [s.criterionId, s]));
    const draft: Record<string, DraftEntry> = {};
    for (const c of data.criteria) {
        const existing = byId.get(c.id);
        draft[c.id] = {
            scoreInput: existing?.score !== null && existing?.score !== undefined ? String(existing.score) : "",
            scoreValue: existing?.score ?? null,
            comment: existing?.comment ?? "",
        };
    }
    return draft;
}

export function GradingWorkspaceView({ data }: { data: GradingWorkspaceData }) {
    const router = useRouter();
    const toast = useToast();

    const finalVersion = useMemo(
        () => data.versions.find((v) => v.isFinal) ?? data.versions[data.versions.length - 1] ?? null,
        [data.versions],
    );
    const [selectedVersionNum, setSelectedVersionNum] = useState<number | null>(finalVersion?.version ?? null);
    const activeVersion: SubmissionVersionItem | null = useMemo(
        () => data.versions.find((v) => v.version === selectedVersionNum) ?? finalVersion,
        [data.versions, selectedVersionNum, finalVersion],
    );

    // Chuyển tab trên màn hình nhỏ (< lg)
    const [mobilePane, setMobilePane] = useState<"submission" | "rubric">("submission");

    const [draft, setDraft] = useState<Record<string, DraftEntry>>(() => buildInitialDraft(data));
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
    const [saveError, setSaveError] = useState<string | null>(null);
    const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
    const [downloadingFileId, setDownloadingFileId] = useState<string | null>(null);
    const [confirmFinishOpen, setConfirmFinishOpen] = useState(false);

    const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const isSavingRef = useRef(false);
    const draftRef = useRef(draft);
    useEffect(() => {
        draftRef.current = draft;
    }, [draft]);

    const criteriaDefs: CriterionDef[] = useMemo(
        () => data.criteria.map((c) => ({ id: c.id, weight: c.weight, position: c.position })),
        [data.criteria],
    );

    const scoredCount = useMemo(
        () => data.criteria.filter((c) => draft[c.id]?.scoreValue !== null && draft[c.id]?.scoreValue !== undefined).length,
        [data.criteria, draft],
    );

    // Tính tổng điểm tức thời bằng đúng hàm aggregateScores trong src/modules/grading/scoring.ts
    const instantTotal = useMemo(() => {
        if (data.criteria.length === 0 || scoredCount !== data.criteria.length) return null;
        const entries: ScoreEntry[] = [];
        for (const c of data.criteria) {
            const val = draft[c.id]?.scoreValue;
            if (val === null || val === undefined || !isValidScore(val)) return null;
            entries.push({ criterionId: c.id, graderId: "me", score: val });
        }
        try {
            return aggregateScores(criteriaDefs, entries).total;
        } catch {
            return null;
        }
    }, [data.criteria, criteriaDefs, draft, scoredCount]);

    const collectValidPayload = useCallback(() => {
        const entries: { criterionId: string; score: number; comment: string }[] = [];
        for (const c of data.criteria) {
            const item = draftRef.current[c.id];
            if (!item || item.scoreValue === null || !isValidScore(item.scoreValue)) continue;
            entries.push({
                criterionId: c.id,
                score: item.scoreValue,
                comment: item.comment.trim(),
            });
        }
        return entries;
    }, [data.criteria]);

    const flushSave = useCallback(async (): Promise<boolean> => {
        if (!data.canEdit) return true;
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = null;
        }
        const entries = collectValidPayload();
        if (entries.length === 0) {
            setSaveStatus("idle");
            return true;
        }
        if (isSavingRef.current) return true;
        isSavingRef.current = true;
        setSaveStatus("saving");
        setSaveError(null);
        try {
            await apiFetch(`/api/v1/grading/applications/${data.applicationId}/scores`, {
                method: "PUT",
                body: { entries },
            });
            setSaveStatus("saved");
            setLastSavedAt(new Date().toISOString());
            return true;
        } catch (err) {
            setSaveStatus("error");
            setSaveError(describeError(err));
            return false;
        } finally {
            isSavingRef.current = false;
        }
    }, [data.canEdit, data.applicationId, collectValidPayload]);

    const scheduleAutoSave = useCallback(() => {
        if (!data.canEdit) return;
        setSaveStatus("dirty");
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
        }
        debounceTimerRef.current = setTimeout(() => {
            void flushSave();
        }, 800);
    }, [data.canEdit, flushSave]);

    useEffect(() => {
        return () => {
            if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        };
    }, []);

    const handleScoreInputChange = (criterionId: string, raw: string) => {
        if (!data.canEdit) return;
        const parsed = parseScoreString(raw);
        setDraft((prev) => ({
            ...prev,
            [criterionId]: {
                ...(prev[criterionId] ?? { scoreInput: "", scoreValue: null, comment: "" }),
                scoreInput: raw,
                scoreValue: parsed.value,
            },
        }));
        setFieldErrors((prev) => {
            const next = { ...prev };
            if (parsed.error) next[criterionId] = parsed.error;
            else delete next[criterionId];
            return next;
        });
        if (!parsed.error && parsed.value !== null) {
            scheduleAutoSave();
        }
    };

    const handleSliderChange = (criterionId: string, val: number | number[]) => {
        if (!data.canEdit) return;
        const num = Array.isArray(val) ? val[0] : val;
        if (num === undefined || !isValidScore(num)) return;
        setDraft((prev) => ({
            ...prev,
            [criterionId]: {
                ...(prev[criterionId] ?? { scoreInput: "", scoreValue: null, comment: "" }),
                scoreInput: String(num),
                scoreValue: num,
            },
        }));
        setFieldErrors((prev) => {
            const next = { ...prev };
            delete next[criterionId];
            return next;
        });
        scheduleAutoSave();
    };

    const handleCommentChange = (criterionId: string, comment: string) => {
        if (!data.canEdit) return;
        setDraft((prev) => ({
            ...prev,
            [criterionId]: {
                ...(prev[criterionId] ?? { scoreInput: "", scoreValue: null, comment: "" }),
                comment,
            },
        }));
        if (draftRef.current[criterionId]?.scoreValue !== null) {
            scheduleAutoSave();
        }
    };

    const handleDownloadFile = async (fileId: string) => {
        if (downloadingFileId) return;
        setDownloadingFileId(fileId);
        try {
            const res = await apiFetch<{ url: string; fileName: string }>(
                `/api/v1/files/sign?kind=submission&id=${encodeURIComponent(fileId)}`,
            );
            window.open(res.url, "_blank", "noopener,noreferrer");
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setDownloadingFileId(null);
        }
    };

    const handleOpenFinishDialog = () => {
        const missingErrors: Record<string, string> = {};
        for (const c of data.criteria) {
            const item = draft[c.id];
            if (!item || item.scoreValue === null || !isValidScore(item.scoreValue)) {
                missingErrors[c.id] = `Vui lòng nhập điểm hợp lệ (0–10, bước 0,5) cho tiêu chí “${c.name}”`;
            }
        }
        if (Object.keys(missingErrors).length > 0) {
            setFieldErrors((prev) => ({ ...prev, ...missingErrors }));
            toast.error("Còn tiêu chí chưa chấm hoặc điểm không hợp lệ.");
            return;
        }
        setConfirmFinishOpen(true);
    };

    const handleConfirmFinish = async () => {
        const saved = await flushSave();
        if (!saved) {
            throw new Error("Không lưu được điểm trước khi hoàn tất. Vui lòng thử lại.");
        }
        await apiFetch(`/api/v1/grading/applications/${data.applicationId}/finish`, {
            method: "POST",
        });
        toast.success("Đã hoàn tất phiếu chấm bài.");
        router.refresh();
    };

    const candidateHeading = data.studentName ?? data.anonymousCode;

    return (
        <div className="flex flex-col gap-5">
            <ChallengeSubnav
                challenge={data.challenge}
                active="grading"
                backHref={`/company/challenges/${data.challenge.id}/grading`}
                backLabel="Quay lại danh sách bài nộp"
            />

            {/* Thanh tiêu đề & trạng thái lưu */}
            <header className="flex flex-col gap-3 rounded-xl border border-secondary bg-primary p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-lg font-semibold text-primary sm:text-xl">{candidateHeading}</h1>
                        <StatusBadge kind="application" status={data.applicationStatus} size="sm" />
                        {data.anonymized && (
                            <Badge size="sm" type="pill-color" color="gray">
                                Ẩn danh khi chấm
                            </Badge>
                        )}
                    </div>
                    <p className="text-xs text-tertiary">
                        {data.studentName
                            ? `${data.anonymousCode}${data.studentCode ? ` · ${data.studentCode}` : ""}`
                            : "Thông tin định danh ứng viên được ẩn trong giai đoạn chấm điểm."}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    {data.canEdit && (
                        <div className="flex items-center gap-2 text-xs text-tertiary" aria-live="polite">
                            {saveStatus === "saving" && <span>Đang tự động lưu...</span>}
                            {saveStatus === "dirty" && <span>Có thay đổi chưa lưu...</span>}
                            {saveStatus === "saved" && lastSavedAt && (
                                <span className="inline-flex items-center gap-1 text-success-primary">
                                    <CheckCircle className="size-4" aria-hidden="true" />
                                    Đã lưu ({formatDateTime(lastSavedAt)})
                                </span>
                            )}
                            {saveStatus === "error" && (
                                <span className="inline-flex items-center gap-1 text-error-primary">
                                    <AlertCircle className="size-4" aria-hidden="true" />
                                    Lưu thất bại
                                </span>
                            )}
                        </div>
                    )}

                    {data.canEdit && (
                        <>
                            <Button
                                color="secondary"
                                size="sm"
                                iconLeading={Save01}
                                isLoading={saveStatus === "saving"}
                                onClick={() => void flushSave()}
                            >
                                Lưu nháp
                            </Button>
                            <Button
                                color="primary"
                                size="sm"
                                iconLeading={CheckCircle}
                                onClick={handleOpenFinishDialog}
                            >
                                Hoàn tất chấm
                            </Button>
                        </>
                    )}
                </div>
            </header>

            {saveError && (
                <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-error bg-error-primary px-4 py-3 text-sm text-error-primary">
                    <span className="flex items-center gap-2">
                        <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                        {saveError}
                    </span>
                    <Button color="secondary" size="sm" onClick={() => void flushSave()}>
                        Thử lưu lại
                    </Button>
                </div>
            )}

            {data.disagreements.length > 0 && (
                <div role="alert" className="flex items-start gap-3 rounded-xl border border-error bg-error-primary p-4">
                    <AlertTriangle className="mt-0.5 size-5 shrink-0 text-fg-error-primary" aria-hidden="true" />
                    <div className="flex flex-col gap-0.5 text-sm">
                        <p className="font-semibold text-error-primary">
                            Cảnh báo lệch điểm ≥ 3 điểm giữa các người chấm
                        </p>
                        <p className="text-secondary">
                            Tiêu chí lệch:{" "}
                            {data.disagreements
                                .map((d) => `${d.criterionName} (lệch ${formatNumber(d.diff, 1)} điểm)`)
                                .join("; ")}
                        </p>
                    </div>
                </div>
            )}

            {/* Chuyển tab trên mobile (< lg) */}
            <div className="flex rounded-lg bg-secondary p-1 lg:hidden" role="tablist" aria-label="Khu vực chấm bài">
                <button
                    type="button"
                    role="tab"
                    aria-selected={mobilePane === "submission"}
                    onClick={() => setMobilePane("submission")}
                    className={`flex-1 rounded-md px-3 py-2 text-sm font-semibold transition ${
                        mobilePane === "submission"
                            ? "bg-primary text-primary shadow-xs"
                            : "text-tertiary hover:text-primary"
                    }`}
                >
                    Bài nộp {activeVersion ? `(v${activeVersion.version})` : ""}
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={mobilePane === "rubric"}
                    onClick={() => setMobilePane("rubric")}
                    className={`flex-1 rounded-md px-3 py-2 text-sm font-semibold transition ${
                        mobilePane === "rubric"
                            ? "bg-primary text-primary shadow-xs"
                            : "text-tertiary hover:text-primary"
                    }`}
                >
                    Phiếu chấm ({scoredCount}/{data.criteria.length})
                </button>
            </div>

            {/* CHIA ĐÔI màn hình trên desktop (lg:grid-cols-12) */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
                {/* Cột trái: Bài nộp */}
                <section
                    aria-label="Nội dung bài nộp"
                    className={`flex flex-col gap-4 rounded-xl border border-secondary bg-primary p-5 lg:col-span-6 ${
                        mobilePane === "submission" ? "flex" : "hidden lg:flex"
                    }`}
                >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-secondary pb-3">
                        <div>
                            <h2 className="text-md font-semibold text-primary">Bài nộp của ứng viên</h2>
                            <p className="text-xs text-tertiary">
                                Phiên bản cuối cùng luôn là bản chính thức được chấm điểm.
                            </p>
                        </div>

                        {data.versions.length > 1 && (
                            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Chọn phiên bản bài nộp">
                                {data.versions.map((v) => {
                                    const isSelected = activeVersion?.version === v.version;
                                    return (
                                        <button
                                            key={v.version}
                                            type="button"
                                            onClick={() => setSelectedVersionNum(v.version)}
                                            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                                                isSelected
                                                    ? "bg-brand-primary_alt text-brand-secondary ring-1 ring-brand"
                                                    : "bg-secondary text-secondary hover:bg-tertiary"
                                            }`}
                                        >
                                            v{v.version}
                                            {v.isFinal ? " (Bản chấm)" : ""}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {!activeVersion ? (
                        <EmptyState
                            icon={File06}
                            title="Không tìm thấy phiên bản bài nộp"
                            description="Ứng viên chưa có bản nộp nào được ghi nhận."
                        />
                    ) : (
                        <div className="flex flex-col gap-5">
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary px-3.5 py-2.5 text-xs">
                                <span className="font-semibold text-primary">
                                    Phiên bản v{activeVersion.version}
                                </span>
                                <div className="flex items-center gap-2">
                                    <span className="tabular text-tertiary">
                                        Nộp lúc {formatDateTime(activeVersion.submittedAt)}
                                    </span>
                                    {activeVersion.isFinal ? (
                                        <Badge size="sm" type="pill-color" color="success">
                                            Bản được chấm
                                        </Badge>
                                    ) : (
                                        <Badge size="sm" type="pill-color" color="warning">
                                            Bản cũ (tham khảo)
                                        </Badge>
                                    )}
                                </div>
                            </div>

                            {/* Liên kết ngoài (chỉ https, mở tab mới noopener noreferrer) */}
                            <div className="flex flex-col gap-2.5">
                                <h3 className="text-sm font-semibold text-primary">Liên kết sản phẩm</h3>
                                <div className="flex flex-col gap-2">
                                    {(
                                        [
                                            { label: "Kho mã nguồn (Git)", url: activeVersion.repoUrl, icon: Code02 },
                                            { label: "Bản chạy thử (Demo)", url: activeVersion.demoUrl, icon: Globe02 },
                                            { label: "Video trình bày", url: activeVersion.videoUrl, icon: PlayCircle },
                                        ] as const
                                    ).map((item) => {
                                        const Icon = item.icon;
                                        const safe = isSafeHttpsUrl(item.url);
                                        return (
                                            <div
                                                key={item.label}
                                                className="flex items-center justify-between gap-3 rounded-lg border border-secondary px-3.5 py-2.5"
                                            >
                                                <div className="flex min-w-0 items-center gap-2.5">
                                                    <Icon className="size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-medium text-tertiary">{item.label}</p>
                                                        {safe ? (
                                                            <p className="truncate text-sm text-primary">{item.url}</p>
                                                        ) : (
                                                            <p className="text-sm text-quaternary">
                                                                {item.url ? "Liên kết không hợp lệ (chỉ hỗ trợ https://)" : "Không có"}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>
                                                {safe && (
                                                    <a
                                                        href={item.url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold text-brand-secondary transition hover:bg-brand-primary_alt focus-visible:outline-2 focus-visible:outline-brand"
                                                    >
                                                        Mở liên kết
                                                        <LinkExternal01 className="size-3.5" aria-hidden="true" />
                                                    </a>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Tệp đính kèm tải qua URL ký */}
                            <div className="flex flex-col gap-2.5">
                                <h3 className="text-sm font-semibold text-primary">
                                    Tệp báo cáo & đính kèm ({activeVersion.files.length})
                                </h3>
                                {activeVersion.files.length === 0 ? (
                                    <p className="text-sm text-tertiary">Ứng viên không đính kèm tệp nào ở phiên bản này.</p>
                                ) : (
                                    <ul className="flex flex-col gap-2">
                                        {activeVersion.files.map((file) => (
                                            <li
                                                key={file.id}
                                                className="flex items-center justify-between gap-3 rounded-lg border border-secondary px-3.5 py-2.5"
                                            >
                                                <div className="flex min-w-0 items-center gap-2.5">
                                                    <File06 className="size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                                    <div className="min-w-0">
                                                        <p className="truncate text-sm font-medium text-primary">
                                                            {file.fileName}
                                                        </p>
                                                        <p className="text-xs text-tertiary">
                                                            {FILE_KIND_LABEL[file.kind] ?? file.kind} · {formatFileSize(file.size)}
                                                        </p>
                                                    </div>
                                                </div>
                                                <Button
                                                    color="secondary"
                                                    size="sm"
                                                    iconLeading={Download01}
                                                    isLoading={downloadingFileId === file.id}
                                                    onClick={() => void handleDownloadFile(file.id)}
                                                >
                                                    Xem / Tải
                                                </Button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>

                            {/* Ghi chú bài nộp */}
                            <div className="flex flex-col gap-1.5">
                                <h3 className="text-sm font-semibold text-primary">Ghi chú của ứng viên</h3>
                                {activeVersion.notes.trim() ? (
                                    <div className="whitespace-pre-wrap rounded-lg bg-secondary p-3.5 text-sm text-secondary">
                                        {activeVersion.notes}
                                    </div>
                                ) : (
                                    <p className="text-sm text-tertiary">Không có ghi chú.</p>
                                )}
                            </div>
                        </div>
                    )}
                </section>

                {/* Cột phải: Phiếu chấm */}
                <section
                    aria-label="Phiếu chấm điểm"
                    className={`flex flex-col gap-4 rounded-xl border border-secondary bg-primary p-5 lg:col-span-6 ${
                        mobilePane === "rubric" ? "flex" : "hidden lg:flex"
                    }`}
                >
                    {/* Tổng điểm tức thời */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-secondary p-4">
                        <div>
                            <h2 className="text-md font-semibold text-primary">Phiếu chấm theo rubric</h2>
                            <p className="text-xs text-tertiary">
                                Công thức: Tổng = Σ(trọng số × điểm) / 100, làm tròn 2 chữ số thập phân.
                            </p>
                        </div>
                        <div className="text-right">
                            <p className="text-xs font-medium text-tertiary">
                                {data.myAssignment ? "Tổng điểm của bạn" : "Tổng điểm tổng hợp"}
                            </p>
                            <p className="tabular text-display-xs font-semibold text-primary">
                                {data.myAssignment
                                    ? instantTotal !== null
                                        ? `${formatNumber(instantTotal, 2)} / 10`
                                        : `Chưa đủ (${scoredCount}/${data.criteria.length})`
                                    : data.aggregatedTotal !== null
                                      ? `${formatNumber(data.aggregatedTotal, 2)} / 10`
                                      : "Chưa chấm xong"}
                            </p>
                        </div>
                    </div>

                    {/* Thông báo chế độ chỉ xem nếu không được sửa */}
                    {!data.canEdit && (
                        <div className="rounded-lg border border-secondary bg-secondary px-3.5 py-2.5 text-sm text-secondary">
                            {data.myAssignment?.status === "DONE"
                                ? `Bạn đã hoàn tất phiếu chấm lúc ${formatDateTime(data.myAssignment.finishedAt)}. Phiếu chấm đã khóa và không thể chỉnh sửa.`
                                : data.challenge.status !== "GRADING"
                                  ? "Bài toán không còn ở giai đoạn chấm điểm nên phiếu chấm đang ở chế độ chỉ xem."
                                  : "Bạn chưa được phân công chấm bài nộp này nên chỉ có quyền xem."}
                        </div>
                    )}

                    {/* Danh sách tiêu chí */}
                    {data.myAssignment ? (
                        <div className="flex flex-col gap-4">
                            {data.criteria.map((c) => {
                                const item = draft[c.id] ?? { scoreInput: "", scoreValue: null, comment: "" };
                                const errMsg = fieldErrors[c.id];
                                const inputId = `score-${c.id}`;
                                const errId = `score-err-${c.id}`;

                                return (
                                    <div
                                        key={c.id}
                                        className={`flex flex-col gap-3 rounded-xl border p-4 ${
                                            errMsg ? "border-error bg-error-primary/20" : "border-secondary bg-primary"
                                        }`}
                                    >
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <h3 className="text-sm font-semibold text-primary">{c.name}</h3>
                                                    <Badge size="sm" type="pill-color" color="gray">
                                                        {c.category}
                                                    </Badge>
                                                </div>
                                                {c.description && (
                                                    <p className="mt-1 text-xs text-tertiary">{c.description}</p>
                                                )}
                                            </div>
                                            <Badge size="sm" type="pill-color" color="brand">
                                                Trọng số {c.weight}%
                                            </Badge>
                                        </div>

                                        {/* Thanh trượt + ô nhập số 0..10 bước 0,5 */}
                                        <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-12">
                                            <div className="sm:col-span-8">
                                                <Slider
                                                    aria-label={`Điểm cho tiêu chí ${c.name}`}
                                                    minValue={0}
                                                    maxValue={10}
                                                    step={0.5}
                                                    value={item.scoreValue ?? 0}
                                                    isDisabled={!data.canEdit}
                                                    onChange={(val) => handleSliderChange(c.id, val)}
                                                />
                                                <div className="mt-0.5 flex justify-between text-[11px] tabular text-quaternary">
                                                    <span>0</span>
                                                    <span>2,5</span>
                                                    <span>5</span>
                                                    <span>7,5</span>
                                                    <span>10</span>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2 sm:col-span-4 sm:justify-end">
                                                <label htmlFor={inputId} className="sr-only">
                                                    Nhập điểm cho {c.name}
                                                </label>
                                                <input
                                                    id={inputId}
                                                    type="number"
                                                    min={0}
                                                    max={10}
                                                    step={0.5}
                                                    disabled={!data.canEdit}
                                                    value={item.scoreInput}
                                                    onChange={(e) => handleScoreInputChange(c.id, e.target.value)}
                                                    placeholder="0–10"
                                                    aria-invalid={Boolean(errMsg)}
                                                    aria-describedby={errMsg ? errId : undefined}
                                                    className="tabular w-24 rounded-lg bg-primary px-3 py-2 text-right text-sm font-semibold text-primary shadow-xs ring-1 ring-primary ring-inset outline-hidden focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:bg-secondary disabled:opacity-60"
                                                />
                                                <span className="text-xs text-tertiary">/ 10</span>
                                            </div>
                                        </div>

                                        <FieldError id={errId} message={errMsg} />

                                        {/* Nhận xét (khuyến khích) */}
                                        <div className="flex flex-col gap-1">
                                            <TextArea
                                                label="Nhận xét (khuyến khích)"
                                                placeholder="Ghi rõ điểm mạnh, điểm cần cải thiện để sinh viên nhận được phản hồi hữu ích..."
                                                rows={2}
                                                isDisabled={!data.canEdit}
                                                value={item.comment}
                                                onChange={(val) => handleCommentChange(c.id, val)}
                                            />
                                            <div className="flex justify-end">
                                                <CharCounter value={item.comment} max={3000} />
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ) : null}

                    {/* Điểm của các người chấm khác (chỉ hiện khi được phép xem) */}
                    {data.otherGraders.length > 0 && (
                        <div className="flex flex-col gap-3 border-t border-secondary pt-4">
                            <h3 className="text-sm font-semibold text-primary">Kết quả từ các người chấm</h3>
                            <div className="flex flex-col gap-3">
                                {data.otherGraders.map((g) => (
                                    <div key={g.graderId} className="rounded-lg border border-secondary p-3.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-sm font-semibold text-primary">{g.graderName}</span>
                                            <Badge
                                                size="sm"
                                                type="pill-color"
                                                color={g.status === "DONE" ? "success" : "warning"}
                                            >
                                                {g.status === "DONE" ? "Đã hoàn tất" : "Đang chấm"}
                                            </Badge>
                                        </div>
                                        {g.scores.length > 0 ? (
                                            <ul className="mt-2.5 flex flex-col gap-2 text-xs">
                                                {data.criteria.map((c) => {
                                                    const sc = g.scores.find((s) => s.criterionId === c.id);
                                                    return (
                                                        <li
                                                            key={c.id}
                                                            className="flex flex-col gap-0.5 border-t border-secondary pt-2 first:border-t-0 first:pt-0"
                                                        >
                                                            <div className="flex items-center justify-between gap-2">
                                                                <span className="font-medium text-secondary">
                                                                    {c.name} ({c.weight}%)
                                                                </span>
                                                                <span className="tabular font-semibold text-primary">
                                                                    {sc ? `${formatNumber(sc.score, 1)} / 10` : "—"}
                                                                </span>
                                                            </div>
                                                            {sc?.comment && (
                                                                <p className="text-tertiary">{sc.comment}</p>
                                                            )}
                                                        </li>
                                                    );
                                                })}
                                            </ul>
                                        ) : (
                                            <p className="mt-2 text-xs text-tertiary">Chưa có điểm được ghi nhận.</p>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </section>
            </div>

            <ConfirmDialog
                isOpen={confirmFinishOpen}
                onOpenChange={setConfirmFinishOpen}
                title="Xác nhận hoàn tất phiếu chấm?"
                description={
                    <div className="flex flex-col gap-2">
                        <p>
                            Tổng điểm bạn chấm cho <strong>{candidateHeading}</strong> là{" "}
                            <strong className="tabular text-primary">
                                {instantTotal !== null ? `${formatNumber(instantTotal, 2)} / 10` : "—"}
                            </strong>
                            .
                        </p>
                        <p>
                            Sau khi hoàn tất, phiếu chấm của bạn sẽ bị khóa và không thể chỉnh sửa. Khi tất cả người chấm được phân công đều hoàn tất, bài nộp sẽ chuyển sang trạng thái Đã chấm.
                        </p>
                    </div>
                }
                confirmLabel="Hoàn tất chấm"
                onConfirm={handleConfirmFinish}
            />
        </div>
    );
}
