"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
    AlertCircle,
    ArrowLeft,
    CheckCircle,
    Columns03,
    Eye,
    File06,
    HelpCircle,
    Scale01,
    Users01,
    XCircle,
} from "@untitledui/icons";
import type { Selection } from "react-aria-components";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Dropdown } from "@/components/base/dropdown/dropdown";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CursorPagination } from "@/components/shared/cursor-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import { ApplicantCompareDrawer } from "./applicant-compare-drawer";
import { ApplicantExplainDrawer } from "./applicant-explain-drawer";
import { ApplicantsDistribution } from "./applicants-distribution";
import { ApplicantsFilters } from "./applicants-filters";
import { CvViewerDrawer, toCvViewerTarget, type CvViewerTarget } from "./cv-viewer-drawer";
import { RejectApplicantsModal } from "./reject-applicants-modal";
import {
    computeSkillMatchSummary,
    fitScoreLabel,
    hasActiveAiScoreFilter,
    type ApplicantItem,
    type ApplicantsDistributionData,
    type ApplicantsFilterState,
    type ChallengeApplicantContext,
    type FilterOption,
} from "./types";

export interface ApplicantsManagerViewProps {
    challenge: ChallengeApplicantContext;
    items: ApplicantItem[];
    nextCursor: string | null;
    distribution: ApplicantsDistributionData;
    filters: ApplicantsFilterState;
    majors: FilterOption[];
    skills: FilterOption[];
    canWrite: boolean;
    aiEnabled: boolean;
}

type ColumnKey =
    | "student"
    | "major"
    | "year"
    | "gpa"
    | "skills"
    | "fitScore"
    | "potentialScore"
    | "workScore"
    | "status"
    | "appliedAt"
    | "actions";

interface ColumnDef {
    key: ColumnKey;
    label: string;
    aiHint?: boolean;
    align?: "left" | "right";
}

export function ApplicantsManagerView({
    challenge,
    items,
    nextCursor,
    distribution,
    filters,
    majors,
    skills,
    canWrite,
    aiEnabled,
}: ApplicantsManagerViewProps) {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const toast = useToast();

    const allColumns = useMemo<ColumnDef[]>(() => {
        const cols: ColumnDef[] = [
            { key: "student", label: "Ứng viên" },
            { key: "major", label: "Ngành" },
            { key: "year", label: "Năm", align: "right" },
        ];
        if (challenge.gpaFilterEnabled) {
            cols.push({ key: "gpa", label: "GPA", align: "right" });
        }
        cols.push(
            { key: "skills", label: "Kỹ năng khớp" },
            { key: "fitScore", label: "% phù hợp", aiHint: true, align: "right" },
            { key: "potentialScore", label: "Điểm tiềm năng", aiHint: true, align: "right" },
            { key: "workScore", label: "Điểm bài làm", align: "right" },
            { key: "status", label: "Trạng thái" },
            { key: "appliedAt", label: "Ngày nộp đơn" },
            { key: "actions", label: "Thao tác", align: "right" },
        );
        return cols;
    }, [challenge.gpaFilterEnabled]);

    const colStorageKey = `jobconnect:applicants-cols:${challenge.id}`;
    const rawCols = useSyncExternalStore(
        (cb) => {
            window.addEventListener("storage", cb);
            window.addEventListener("jobconnect:cols-change", cb);
            return () => {
                window.removeEventListener("storage", cb);
                window.removeEventListener("jobconnect:cols-change", cb);
            };
        },
        () => {
            try {
                return window.localStorage.getItem(colStorageKey) ?? "";
            } catch {
                return "";
            }
        },
        () => "",
    );

    const visibleCols = useMemo<ColumnKey[]>(() => {
        if (!rawCols) return allColumns.map((c) => c.key);
        try {
            const parsed = JSON.parse(rawCols) as ColumnKey[];
            const valid = parsed.filter((k) => allColumns.some((c) => c.key === k));
            return valid.length > 0 ? valid : allColumns.map((c) => c.key);
        } catch {
            return allColumns.map((c) => c.key);
        }
    }, [rawCols, allColumns]);

    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [explainTarget, setExplainTarget] = useState<ApplicantItem | null>(null);
    const [cvTarget, setCvTarget] = useState<CvViewerTarget | null>(null);
    const [compareOpen, setCompareOpen] = useState(false);
    const [confirmShortlistOpen, setConfirmShortlistOpen] = useState(false);
    const [rejectOpen, setRejectOpen] = useState(false);

    const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
    const activeSelectedIds = useMemo(
        () => items.filter((i) => selectedIds.has(i.id)).map((i) => i.id),
        [items, selectedIds],
    );
    const selectedApplicants = useMemo(
        () => activeSelectedIds.map((id) => itemById.get(id)!).filter(Boolean),
        [activeSelectedIds, itemById],
    );
    const selectedAppliedIds = useMemo(
        () => selectedApplicants.filter((a) => a.status === "APPLIED").map((a) => a.id),
        [selectedApplicants],
    );

    const canShortlistPhase = challenge.status === "OPEN" || challenge.status === "SCREENING";
    const overSlotQuota = selectedAppliedIds.length > challenge.slotsLeft;
    const allVisibleSelected = items.length > 0 && activeSelectedIds.length === items.length;
    const aiFilterActive = hasActiveAiScoreFilter(filters);

    const toggleRow = (id: string, checked: boolean) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (checked) next.add(id);
            else next.delete(id);
            return next;
        });
    };

    const toggleAll = (checked: boolean) => {
        setSelectedIds(checked ? new Set(items.map((i) => i.id)) : new Set());
    };

    const handleToggleColumns = (sel: Selection) => {
        const next = (sel === "all" ? allColumns.map((c) => c.key) : Array.from(sel, String)) as ColumnKey[];
        if (next.length === 0) return;
        window.localStorage.setItem(colStorageKey, JSON.stringify(next));
        window.dispatchEvent(new Event("jobconnect:cols-change"));
    };

    const handleShowHiddenAiApplicants = () => {
        const qs = new URLSearchParams(searchParams.toString());
        qs.delete("fitMin");
        qs.delete("fitMax");
        qs.delete("potentialMin");
        qs.delete("requiredMet");
        qs.delete("cursor");
        const str = qs.toString();
        router.replace(str ? `${pathname}?${str}` : pathname, { scroll: false });
    };

    const handleShortlistConfirm = async () => {
        try {
            const res = await apiFetch<{ shortlisted: number; slotsLeft: number }>(
                `/api/v1/applications/challenge/${challenge.id}/shortlist`,
                {
                    method: "POST",
                    body: { applicationIds: selectedAppliedIds },
                },
            );
            toast.success(
                `Đã chọn ${res.shortlisted} ứng viên vào vòng làm bài. Còn ${formatNumber(res.slotsLeft)} suất.`,
            );
            setSelectedIds(new Set());
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
            throw err;
        }
    };

    const isColVisible = (key: ColumnKey) => visibleCols.includes(key);

    const renderAiScoreCell = (app: ApplicantItem, kind: "fit" | "potential") => {
        if (!aiEnabled) {
            return <span className="text-xs text-tertiary">AI đang tắt</span>;
        }
        if (!app.student.aiScoreVisible) {
            return (
                <Badge color="gray" size="sm">
                    Không dùng điểm AI
                </Badge>
            );
        }
        const val = kind === "fit" ? app.fitScore : app.potentialScore;
        if (val === null) {
            return <span className="text-xs text-tertiary">Đang tính…</span>;
        }
        return (
            <button
                type="button"
                onClick={() => setExplainTarget(app)}
                className="group inline-flex flex-col items-end rounded-md px-1.5 py-0.5 text-right transition hover:bg-secondary focus-visible:outline-2 focus-visible:outline-brand"
                aria-label={`Xem giải thích ${kind === "fit" ? "% phù hợp" : "điểm tiềm năng"} AI gợi ý của ${app.student.fullName}`}
            >
                <span className="tabular inline-flex items-center gap-1 font-semibold text-brand-secondary group-hover:underline">
                    {kind === "fit" ? `${formatNumber(val)}%` : formatNumber(val)}
                    <HelpCircle className="size-3.5 text-fg-quaternary group-hover:text-brand-secondary" aria-hidden="true" />
                </span>
                <span className="text-[11px] text-tertiary">
                    {kind === "fit" ? fitScoreLabel(val) : "AI gợi ý"}
                </span>
            </button>
        );
    };

    return (
        <div className="flex flex-col gap-5">
            <div>
                <Link
                    href={`/company/challenges/${challenge.id}`}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-tertiary transition hover:text-primary"
                >
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    Quay lại bài toán
                </Link>
            </div>

            <PageHeader
                title={`Ứng viên — ${challenge.title}`}
                description={
                    <span className="tabular">
                        Tổng {formatNumber(distribution.totalApplicants)} đơn · Đã chọn{" "}
                        {formatNumber(challenge.holdingSlots)}/{formatNumber(challenge.candidateSlots)} suất làm bài (còn{" "}
                        <strong className="font-semibold text-primary">{formatNumber(challenge.slotsLeft)} suất</strong>)
                    </span>
                }
                badge={<StatusBadge kind="challenge" status={challenge.status} />}
                actions={
                    <>
                        <ExportButton
                            kind="applicants"
                            params={{ challengeId: challenge.id }}
                            label="Xuất Excel"
                            size="md"
                        />
                        <Button href={`/company/challenges/${challenge.id}`} color="secondary" size="md">
                            Chi tiết bài toán
                        </Button>
                    </>
                }
            />

            {/* Biểu đồ phân bố điểm AI của toàn bộ ứng viên */}
            <ApplicantsDistribution distribution={distribution} aiEnabled={aiEnabled} />

            {/* Thanh bộ lọc, bộ lọc nhanh, bộ lọc đã lưu & sắp xếp */}
            <ApplicantsFilters
                challengeId={challenge.id}
                filters={filters}
                majors={majors}
                skills={skills}
                gpaFilterEnabled={challenge.gpaFilterEnabled}
                aiEnabled={aiEnabled}
            />

            {/* Thông báo số ứng viên bị ẩn vì tắt điểm AI khi đang lọc theo điểm AI */}
            {aiFilterActive && distribution.hiddenByStudentCount > 0 && (
                <div
                    role="status"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-secondary bg-secondary/60 px-4 py-3 text-sm"
                >
                    <div className="flex items-center gap-2 text-secondary">
                        <AlertCircle className="size-4 shrink-0 text-fg-warning-secondary" aria-hidden="true" />
                        <span>
                            Có <strong className="tabular font-semibold text-primary">{formatNumber(distribution.hiddenByStudentCount)}</strong>{" "}
                            ứng viên đang bị ẩn khỏi kết quả lọc vì đã tắt hiển thị điểm AI.
                        </span>
                    </div>
                    <Button type="button" color="secondary" size="sm" onClick={handleShowHiddenAiApplicants}>
                        Hiện lại
                    </Button>
                </div>
            )}

            {/* Bảng ứng viên */}
            <section aria-label="Danh sách ứng viên" className="overflow-hidden rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
                {/* Thanh công cụ bảng */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-secondary px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="tabular font-medium text-primary">
                            Hiển thị {formatNumber(items.length)} ứng viên
                        </span>
                        <span className="text-tertiary">·</span>
                        <span className="tabular text-tertiary">
                            Còn <strong className="font-medium text-primary">{formatNumber(challenge.slotsLeft)}</strong>/{formatNumber(challenge.candidateSlots)} suất làm bài
                        </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Dropdown.Root>
                            <Button color="secondary" size="sm" iconLeading={Columns03}>
                                Cột hiển thị
                            </Button>
                            <Dropdown.Popover className="w-60">
                                <Dropdown.Menu
                                    aria-label="Chọn cột hiển thị"
                                    selectionMode="multiple"
                                    selectedKeys={new Set(visibleCols)}
                                    onSelectionChange={handleToggleColumns}
                                >
                                    {allColumns.map((c) => (
                                        <Dropdown.Item key={c.key} id={c.key} label={c.label} selectionIndicator="checkbox" />
                                    ))}
                                </Dropdown.Menu>
                            </Dropdown.Popover>
                        </Dropdown.Root>
                    </div>
                </div>

                {/* Thanh hành động hàng loạt */}
                {activeSelectedIds.length > 0 && (
                    <div
                        role="region"
                        aria-label="Hành động hàng loạt"
                        className="flex flex-wrap items-center justify-between gap-3 border-b border-secondary bg-secondary px-4 py-3"
                    >
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="tabular font-semibold text-primary">
                                Đã chọn {formatNumber(activeSelectedIds.length)} ứng viên
                            </span>
                            <span className="tabular text-xs text-tertiary">
                                (Còn {formatNumber(challenge.slotsLeft)} suất làm bài)
                            </span>
                            {overSlotQuota && canWrite && canShortlistPhase && (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-fg-error-primary">
                                    <AlertCircle className="size-3.5" aria-hidden="true" />
                                    Vượt quá số suất còn lại ({selectedAppliedIds.length}/{challenge.slotsLeft})
                                </span>
                            )}
                            {activeSelectedIds.length > 4 && (
                                <span className="text-xs text-tertiary">
                                    Chỉ so sánh tối đa 4 ứng viên cùng lúc.
                                </span>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                type="button"
                                color="secondary"
                                size="sm"
                                iconLeading={Scale01}
                                isDisabled={activeSelectedIds.length < 2 || activeSelectedIds.length > 4}
                                onClick={() => setCompareOpen(true)}
                            >
                                So sánh ({Math.min(activeSelectedIds.length, 4)}/4)
                            </Button>

                            {canWrite && canShortlistPhase && (
                                <Button
                                    type="button"
                                    color="primary"
                                    size="sm"
                                    iconLeading={CheckCircle}
                                    isDisabled={selectedAppliedIds.length === 0 || overSlotQuota}
                                    onClick={() => setConfirmShortlistOpen(true)}
                                >
                                    Chọn vào vòng làm bài ({selectedAppliedIds.length})
                                </Button>
                            )}

                            {canWrite && (
                                <Button
                                    type="button"
                                    color="secondary-destructive"
                                    size="sm"
                                    iconLeading={XCircle}
                                    isDisabled={selectedAppliedIds.length === 0}
                                    onClick={() => setRejectOpen(true)}
                                >
                                    Loại hồ sơ ({selectedAppliedIds.length})
                                </Button>
                            )}

                            <Button type="button" color="tertiary" size="sm" onClick={() => setSelectedIds(new Set())}>
                                Bỏ chọn
                            </Button>
                        </div>
                    </div>
                )}

                {items.length === 0 ? (
                    <EmptyState
                        icon={Users01}
                        title="Không có ứng viên nào phù hợp"
                        description={
                            distribution.totalApplicants === 0
                                ? "Bài toán này chưa nhận đơn ứng tuyển nào."
                                : "Không tìm thấy ứng viên khớp bộ lọc hiện tại. Thử nới lỏng điều kiện lọc hoặc xóa bộ lọc."
                        }
                        action={
                            distribution.totalApplicants > 0 ? (
                                <Button
                                    type="button"
                                    color="secondary"
                                    size="md"
                                    onClick={() => router.replace(pathname, { scroll: false })}
                                >
                                    Xóa toàn bộ bộ lọc
                                </Button>
                            ) : (
                                <Button href={`/company/challenges/${challenge.id}`} color="secondary" size="md">
                                    Quay lại bài toán
                                </Button>
                            )
                        }
                    />
                ) : (
                    <>
                        {/* Desktop & tablet table */}
                        <div className="hidden overflow-x-auto md:block">
                            <table className="w-full border-collapse text-left text-sm">
                                <thead>
                                    <tr className="border-b border-secondary bg-secondary/50 text-xs font-medium text-tertiary">
                                        <th scope="col" className="w-10 px-4 py-3">
                                            <Checkbox
                                                size="sm"
                                                aria-label="Chọn tất cả ứng viên trên trang này"
                                                isSelected={allVisibleSelected}
                                                isIndeterminate={activeSelectedIds.length > 0 && !allVisibleSelected}
                                                onChange={toggleAll}
                                            />
                                        </th>
                                        {allColumns
                                            .filter((c) => isColVisible(c.key))
                                            .map((col) => (
                                                <th
                                                    key={col.key}
                                                    scope="col"
                                                    className={`whitespace-nowrap px-3.5 py-3 ${
                                                        col.align === "right" ? "text-right" : "text-left"
                                                    }`}
                                                >
                                                    <div
                                                        className={`inline-flex flex-col ${
                                                            col.align === "right" ? "items-end" : "items-start"
                                                        }`}
                                                    >
                                                        <span>{col.label}</span>
                                                        {col.aiHint && (
                                                            <span className="text-[11px] font-normal text-brand-secondary">
                                                                AI gợi ý
                                                            </span>
                                                        )}
                                                    </div>
                                                </th>
                                            ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-secondary">
                                    {items.map((app) => {
                                        const isSelected = selectedIds.has(app.id);
                                        const skillSummary = computeSkillMatchSummary(
                                            challenge.skills,
                                            app.snapshot.skills,
                                        );
                                        return (
                                            <tr
                                                key={app.id}
                                                className={`transition hover:bg-secondary/40 ${
                                                    isSelected ? "bg-brand-primary_alt/30" : ""
                                                }`}
                                            >
                                                <td className="px-4 py-3 align-middle">
                                                    <Checkbox
                                                        size="sm"
                                                        aria-label={`Chọn ứng viên ${app.student.fullName}`}
                                                        isSelected={isSelected}
                                                        onChange={(checked) => toggleRow(app.id, checked)}
                                                    />
                                                </td>

                                                {isColVisible("student") && (
                                                    <td className="px-3.5 py-3 align-middle">
                                                        <div className="flex min-w-40 flex-col">
                                                            <Link
                                                                href={`/company/challenges/${challenge.id}/applicants/${app.id}`}
                                                                className="font-semibold text-brand-secondary hover:underline"
                                                            >
                                                                {app.student.fullName}
                                                            </Link>
                                                            <span className="tabular text-xs text-tertiary">
                                                                {app.student.studentCode ?? "Chưa có mã SV"}
                                                            </span>
                                                        </div>
                                                    </td>
                                                )}

                                                {isColVisible("major") && (
                                                    <td className="max-w-44 truncate px-3.5 py-3 align-middle text-secondary">
                                                        {app.student.majorName ?? "—"}
                                                    </td>
                                                )}

                                                {isColVisible("year") && (
                                                    <td className="tabular px-3.5 py-3 text-right align-middle text-secondary">
                                                        {app.student.yearOfStudy ? `Năm ${app.student.yearOfStudy}` : "—"}
                                                    </td>
                                                )}

                                                {challenge.gpaFilterEnabled && isColVisible("gpa") && (
                                                    <td className="tabular px-3.5 py-3 text-right align-middle font-medium text-primary">
                                                        {app.student.gpa !== null ? formatNumber(app.student.gpa, 2) : "—"}
                                                    </td>
                                                )}

                                                {isColVisible("skills") && (
                                                    <td className="px-3.5 py-3 align-middle">
                                                        {challenge.skills.length === 0 ? (
                                                            <span className="text-xs text-tertiary">—</span>
                                                        ) : (
                                                            <div className="flex flex-col gap-1">
                                                                <span className="tabular text-xs font-medium text-primary">
                                                                    {skillSummary.requiredTotal > 0
                                                                        ? `${skillSummary.requiredMatched}/${skillSummary.requiredTotal} bắt buộc`
                                                                        : `${skillSummary.matchedNames.length} kỹ năng khớp`}
                                                                </span>
                                                                {skillSummary.matchedNames.length > 0 && (
                                                                    <div className="flex flex-wrap gap-1">
                                                                        {skillSummary.matchedNames.slice(0, 2).map((name) => (
                                                                            <Badge key={name} color="gray" size="sm">
                                                                                {name}
                                                                            </Badge>
                                                                        ))}
                                                                        {skillSummary.matchedNames.length > 2 && (
                                                                            <span className="text-xs text-tertiary">
                                                                                +{skillSummary.matchedNames.length - 2}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}
                                                    </td>
                                                )}

                                                {isColVisible("fitScore") && (
                                                    <td className="px-3.5 py-3 text-right align-middle">
                                                        {renderAiScoreCell(app, "fit")}
                                                    </td>
                                                )}

                                                {isColVisible("potentialScore") && (
                                                    <td className="px-3.5 py-3 text-right align-middle">
                                                        {renderAiScoreCell(app, "potential")}
                                                    </td>
                                                )}

                                                {isColVisible("workScore") && (
                                                    <td className="tabular px-3.5 py-3 text-right align-middle font-semibold text-primary">
                                                        {app.workScore !== null ? `${formatNumber(app.workScore, 1)}/10` : "—"}
                                                    </td>
                                                )}

                                                {isColVisible("status") && (
                                                    <td className="px-3.5 py-3 align-middle">
                                                        <StatusBadge kind="application" status={app.status} size="sm" />
                                                    </td>
                                                )}

                                                {isColVisible("appliedAt") && (
                                                    <td className="tabular whitespace-nowrap px-3.5 py-3 align-middle text-xs text-tertiary">
                                                        {formatDateTime(app.appliedAt)}
                                                    </td>
                                                )}

                                                {isColVisible("actions") && (
                                                    <td className="px-3.5 py-3 text-right align-middle">
                                                        <div className="inline-flex items-center justify-end gap-1.5">
                                                            <Button
                                                                type="button"
                                                                color="tertiary"
                                                                size="sm"
                                                                iconLeading={File06}
                                                                onClick={() => setCvTarget(toCvViewerTarget(app))}
                                                            >
                                                                CV
                                                            </Button>
                                                            <Button
                                                                href={`/company/challenges/${challenge.id}/applicants/${app.id}`}
                                                                color="secondary"
                                                                size="sm"
                                                                iconLeading={Eye}
                                                            >
                                                                Xem
                                                            </Button>
                                                        </div>
                                                    </td>
                                                )}
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* Mobile list */}
                        <ul aria-label="Danh sách ứng viên" className="flex flex-col divide-y divide-secondary md:hidden">
                            {items.map((app) => {
                                const isSelected = selectedIds.has(app.id);
                                return (
                                    <li key={app.id} className="flex flex-col gap-3 p-4">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="flex items-start gap-2.5">
                                                <Checkbox
                                                    size="sm"
                                                    aria-label={`Chọn ứng viên ${app.student.fullName}`}
                                                    isSelected={isSelected}
                                                    onChange={(checked) => toggleRow(app.id, checked)}
                                                />
                                                <div className="flex flex-col">
                                                    <Link
                                                        href={`/company/challenges/${challenge.id}/applicants/${app.id}`}
                                                        className="font-semibold text-brand-secondary hover:underline"
                                                    >
                                                        {app.student.fullName}
                                                    </Link>
                                                    <span className="tabular text-xs text-tertiary">
                                                        {app.student.studentCode ?? "—"} · {app.student.majorName ?? "Chưa rõ ngành"}
                                                    </span>
                                                </div>
                                            </div>
                                            <StatusBadge kind="application" status={app.status} size="sm" />
                                        </div>

                                        <dl className="grid grid-cols-3 gap-2 rounded-lg bg-secondary/40 p-2.5 text-xs">
                                            <div>
                                                <dt className="text-tertiary">% phù hợp (AI)</dt>
                                                <dd className="mt-0.5">{renderAiScoreCell(app, "fit")}</dd>
                                            </div>
                                            <div>
                                                <dt className="text-tertiary">Tiềm năng (AI)</dt>
                                                <dd className="mt-0.5">{renderAiScoreCell(app, "potential")}</dd>
                                            </div>
                                            <div>
                                                <dt className="text-tertiary">Điểm bài làm</dt>
                                                <dd className="tabular mt-0.5 font-semibold text-primary">
                                                    {app.workScore !== null ? `${formatNumber(app.workScore, 1)}/10` : "—"}
                                                </dd>
                                            </div>
                                        </dl>

                                        <div className="flex items-center justify-between gap-2">
                                            <span className="tabular text-xs text-tertiary">
                                                Nộp: {formatDateTime(app.appliedAt)}
                                            </span>
                                            <div className="flex items-center gap-2">
                                                <Button
                                                    type="button"
                                                    color="tertiary"
                                                    size="sm"
                                                    iconLeading={File06}
                                                    onClick={() => setCvTarget(toCvViewerTarget(app))}
                                                >
                                                    CV
                                                </Button>
                                                <Button
                                                    href={`/company/challenges/${challenge.id}/applicants/${app.id}`}
                                                    color="secondary"
                                                    size="sm"
                                                >
                                                    Chi tiết
                                                </Button>
                                            </div>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    </>
                )}
            </section>

            <CursorPagination nextCursor={nextCursor} shown={items.length} />

            {/* Drawers & Modals */}
            <ApplicantExplainDrawer
                challengeId={challenge.id}
                applicant={explainTarget}
                onClose={() => setExplainTarget(null)}
            />

            <CvViewerDrawer target={cvTarget} onClose={() => setCvTarget(null)} />

            <ApplicantCompareDrawer
                isOpen={compareOpen}
                onClose={() => setCompareOpen(false)}
                challengeId={challenge.id}
                applicants={selectedApplicants.slice(0, 4)}
                challengeSkills={challenge.skills}
                gpaFilterEnabled={challenge.gpaFilterEnabled}
                aiEnabled={aiEnabled}
                onRemove={(id) => toggleRow(id, false)}
                onOpenCv={(app) => setCvTarget(toCvViewerTarget(app))}
                onOpenExplain={(app) => setExplainTarget(app)}
            />

            <ConfirmDialog
                isOpen={confirmShortlistOpen}
                onOpenChange={setConfirmShortlistOpen}
                title="Chọn ứng viên vào vòng làm bài"
                description={
                    <p>
                        Bạn xác nhận chọn <strong className="tabular">{selectedAppliedIds.length}</strong> ứng viên vào vòng làm bài?
                        Sau khi chọn sẽ còn <strong className="tabular">{Math.max(0, challenge.slotsLeft - selectedAppliedIds.length)}</strong> suất và hệ thống sẽ mở thông tin liên hệ của ứng viên.
                    </p>
                }
                confirmLabel="Xác nhận chọn"
                onConfirm={handleShortlistConfirm}
            />

            <RejectApplicantsModal
                isOpen={rejectOpen}
                onOpenChange={setRejectOpen}
                challengeId={challenge.id}
                applicationIds={selectedAppliedIds}
                onSuccess={() => {
                    setSelectedIds(new Set());
                    router.refresh();
                }}
            />
        </div>
    );
}
