"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    AlertTriangle,
    ArrowRight,
    CheckCircle,
    ClipboardCheck,
    Clock,
    SearchLg,
    UserPlus01,
    Users01,
} from "@untitledui/icons";
import { Badge, BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError } from "@/components/shared/field-error";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { describeError, useApiMutation } from "@/components/shared/use-api";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import { MEMBER_ROLE_LABEL } from "@/modules/common/labels";
import { ChallengeSubnav } from "./challenge-subnav";
import type { ChallengeNavContext, EligibleGraderItem, GradingListRow } from "./types";

type ListFilter = "all" | "mine" | "pending" | "graded" | "disagreed";

interface GradingListViewProps {
    challenge: ChallengeNavContext;
    rows: GradingListRow[];
    eligibleGraders: EligibleGraderItem[];
    canAssign: boolean;
    anonymized: boolean;
    currentUserId: string;
}

export function GradingListView({
    challenge,
    rows,
    eligibleGraders,
    canAssign,
    anonymized,
    currentUserId,
}: GradingListViewProps) {
    const router = useRouter();
    const toast = useToast();

    const [filter, setFilter] = useState<ListFilter>("all");
    const [search, setSearch] = useState("");
    const [showAssignPanel, setShowAssignPanel] = useState(false);
    const [selectedGraderIds, setSelectedGraderIds] = useState<string[]>([]);
    const [assignError, setAssignError] = useState<string | null>(null);

    const assignMutation = useApiMutation<{ graderIds: string[] }, { assigned: number }>(
        `/api/v1/grading/challenges/${challenge.id}/assign`,
        "POST",
    );

    const isGradingStage = challenge.status === "GRADING";
    const isGradableOrClosed = challenge.status === "GRADING" || challenge.status === "CLOSED";

    const metrics = useMemo(() => {
        const totalApps = rows.length;
        const gradedApps = rows.filter((r) => r.status !== "SUBMITTED").length;
        const pendingApps = totalApps - gradedApps;
        const disagreedApps = rows.filter((r) => r.disagreements.length > 0).length;
        const totalAssignments = rows.reduce((sum, r) => sum + r.assignments.length, 0);
        const doneAssignments = rows.reduce(
            (sum, r) => sum + r.assignments.filter((a) => a.status === "DONE").length,
            0,
        );
        const myPendingCount = rows.filter((r) => r.myAssignmentStatus === "PENDING").length;
        const progressPct = totalAssignments > 0 ? Math.round((doneAssignments / totalAssignments) * 100) : 0;
        return {
            totalApps,
            gradedApps,
            pendingApps,
            disagreedApps,
            totalAssignments,
            doneAssignments,
            myPendingCount,
            progressPct,
        };
    }, [rows]);

    const filteredRows = useMemo(() => {
        const q = search.trim().toLowerCase();
        return rows.filter((row) => {
            if (filter === "mine" && row.myAssignmentStatus === null) return false;
            if (filter === "pending" && row.status !== "SUBMITTED") return false;
            if (filter === "graded" && row.status === "SUBMITTED") return false;
            if (filter === "disagreed" && row.disagreements.length === 0) return false;
            if (!q) return true;
            const hay = [
                row.anonymousCode,
                row.studentName ?? "",
                row.studentCode ?? "",
                ...row.assignments.map((a) => a.graderName),
            ]
                .join(" ")
                .toLowerCase();
            return hay.includes(q);
        });
    }, [rows, filter, search]);

    const toggleGrader = (userId: string, checked: boolean) => {
        setAssignError(null);
        setSelectedGraderIds((prev) =>
            checked ? (prev.includes(userId) ? prev : [...prev, userId]) : prev.filter((id) => id !== userId),
        );
    };

    const handleAssignSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (selectedGraderIds.length === 0) {
            setAssignError("Vui lòng chọn ít nhất một người chấm.");
            return;
        }
        setAssignError(null);
        try {
            const res = await assignMutation.run({ graderIds: selectedGraderIds });
            if (res) {
                toast.success(
                    res.assigned > 0
                        ? `Đã phân công thêm ${res.assigned} lượt chấm mới.`
                        : "Những người chấm đã chọn đều đã được phân công cho các bài nộp hiện có.",
                );
                setSelectedGraderIds([]);
                setShowAssignPanel(false);
                router.refresh();
            }
        } catch (err) {
            setAssignError(describeError(err));
        }
    };

    return (
        <div className="flex flex-col gap-6">
            <ChallengeSubnav challenge={challenge} active="grading" />

            <PageHeader
                title="Chấm bài nộp"
                description={
                    anonymized
                        ? "Danh sách bài nộp đang bật chế độ ẩn danh thông tin ứng viên để đảm bảo chấm điểm khách quan."
                        : "Phân công người chấm, theo dõi tiến độ và kiểm soát các bài có độ lệch điểm lớn."
                }
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        {canAssign && isGradingStage && (
                            <Button
                                color={showAssignPanel ? "secondary" : "primary"}
                                size="md"
                                iconLeading={UserPlus01}
                                onClick={() => setShowAssignPanel((v) => !v)}
                            >
                                {showAssignPanel ? "Đóng phân công" : "Phân công người chấm"}
                            </Button>
                        )}
                        <Button color="secondary" size="md" href={`/company/challenges/${challenge.id}/ranking`}>
                            Xem bảng xếp hạng
                        </Button>
                    </div>
                }
            />

            {!isGradableOrClosed && (
                <section className="rounded-xl border border-secondary bg-primary">
                    <EmptyState
                        icon={ClipboardCheck}
                        title="Bài toán chưa đến giai đoạn chấm bài"
                        description="Chấm bài chỉ mở khi bài toán chuyển sang trạng thái Đang chấm (sau khi đóng nhận bài nộp)."
                        action={
                            <Button color="secondary" size="md" href={`/company/challenges/${challenge.id}`}>
                                Quay lại tổng quan bài toán
                            </Button>
                        }
                    />
                </section>
            )}

            {isGradableOrClosed && (
                <>
                    {/* Thống kê tổng quan */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <StatCard
                            label="Tổng bài nộp"
                            value={metrics.totalApps}
                            icon={ClipboardCheck}
                            hint={
                                metrics.myPendingCount > 0
                                    ? `Bạn còn ${metrics.myPendingCount} bài cần chấm`
                                    : "Tất cả lượt chấm của bạn đã xong"
                            }
                        />
                        <StatCard
                            label="Đã chấm xong"
                            value={`${metrics.gradedApps}/${metrics.totalApps}`}
                            icon={CheckCircle}
                            hint={
                                metrics.totalAssignments > 0
                                    ? `${metrics.doneAssignments}/${metrics.totalAssignments} lượt chấm (${metrics.progressPct}%)`
                                    : "Chưa phân công người chấm"
                            }
                        />
                        <StatCard
                            label="Đang chờ chấm"
                            value={metrics.pendingApps}
                            icon={Clock}
                            hint={
                                metrics.pendingApps === 0 && metrics.totalApps > 0
                                    ? "Sẵn sàng công bố kết quả"
                                    : "Cần hoàn tất trước khi công bố"
                            }
                        />
                        <StatCard
                            label="Lệch điểm (≥ 3 điểm)"
                            value={metrics.disagreedApps}
                            icon={AlertTriangle}
                            hint={
                                metrics.disagreedApps > 0
                                    ? "Cần rà soát lại giữa các người chấm"
                                    : "Không có bài lệch điểm lớn"
                            }
                        />
                    </div>

                    {/* Thanh tiến độ tổng */}
                    {metrics.totalAssignments > 0 && (
                        <section
                            aria-label="Tiến độ chấm bài"
                            className="rounded-xl border border-secondary bg-primary p-4"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                                <span className="font-medium text-primary">Tiến độ hoàn tất lượt chấm</span>
                                <span className="tabular font-semibold text-secondary">
                                    {metrics.doneAssignments}/{metrics.totalAssignments} lượt ({metrics.progressPct}%)
                                </span>
                            </div>
                            <div
                                role="progressbar"
                                aria-valuenow={metrics.progressPct}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-label="Phần trăm lượt chấm hoàn tất"
                                className="mt-2 h-2 w-full overflow-hidden rounded-full bg-tertiary"
                            >
                                <div
                                    className="h-full rounded-full bg-brand-solid transition-all duration-200"
                                    style={{ width: `${metrics.progressPct}%` }}
                                />
                            </div>
                        </section>
                    )}

                    {/* Cảnh báo ĐẶC BIỆT khi có bài lệch từ 3 điểm trở lên */}
                    {metrics.disagreedApps > 0 && (
                        <div
                            role="alert"
                            className="flex flex-col gap-3 rounded-xl border border-error bg-error-primary p-4 sm:flex-row sm:items-center sm:justify-between"
                        >
                            <div className="flex items-start gap-3">
                                <AlertTriangle
                                    className="mt-0.5 size-5 shrink-0 text-fg-error-primary"
                                    aria-hidden="true"
                                />
                                <div className="flex flex-col gap-0.5">
                                    <p className="text-sm font-semibold text-error-primary">
                                        Cảnh báo lệch điểm nghiêm trọng: {metrics.disagreedApps} bài nộp có 2 người chấm lệch từ 3 điểm trở lên
                                    </p>
                                    <p className="text-sm text-secondary">
                                        Hãy rà soát lại tiêu chí bị lệch để đảm bảo công bằng trước khi công bố kết quả.
                                    </p>
                                </div>
                            </div>
                            <Button
                                color="secondary"
                                size="sm"
                                onClick={() => setFilter(filter === "disagreed" ? "all" : "disagreed")}
                            >
                                {filter === "disagreed" ? "Hiện tất cả" : "Lọc bài lệch điểm"}
                            </Button>
                        </div>
                    )}

                    {/* Form phân công người chấm (inline) */}
                    {canAssign && isGradingStage && showAssignPanel && (
                        <form
                            onSubmit={handleAssignSubmit}
                            className="flex flex-col gap-4 rounded-xl border border-secondary bg-primary p-5"
                        >
                            <div className="flex flex-col gap-1">
                                <h2 className="text-md font-semibold text-primary">Phân công người chấm</h2>
                                <p className="text-sm text-tertiary">
                                    Chọn thành viên có vai trò Chủ sở hữu hoặc Người chấm. Hệ thống sẽ phân công cho tất cả bài đã nộp và tự bỏ qua các lượt đã phân công trước đó.
                                </p>
                            </div>

                            {eligibleGraders.length === 0 ? (
                                <p className="text-sm text-tertiary">
                                    Chưa có thành viên nào có vai trò Chủ sở hữu hoặc Người chấm đang hoạt động.
                                </p>
                            ) : (
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                    {eligibleGraders.map((member) => {
                                        const checked = selectedGraderIds.includes(member.userId);
                                        return (
                                            <label
                                                key={member.userId}
                                                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition ${
                                                    checked
                                                        ? "border-brand bg-brand-primary_alt"
                                                        : "border-secondary bg-primary hover:bg-secondary"
                                                }`}
                                            >
                                                <Checkbox
                                                    isSelected={checked}
                                                    onChange={(val) => toggleGrader(member.userId, val)}
                                                    aria-label={`Chọn ${member.name}`}
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <p className="truncate text-sm font-medium text-primary">
                                                        {member.name}
                                                        {member.userId === currentUserId && (
                                                            <span className="ml-1.5 text-xs text-tertiary">(Bạn)</span>
                                                        )}
                                                    </p>
                                                    <p className="truncate text-xs text-tertiary">{member.email}</p>
                                                    <span className="mt-1 inline-block text-xs font-medium text-secondary">
                                                        {MEMBER_ROLE_LABEL[member.role]}
                                                    </span>
                                                </div>
                                            </label>
                                        );
                                    })}
                                </div>
                            )}

                            <FieldError message={assignError} />

                            <div className="flex flex-wrap items-center justify-end gap-2">
                                <Button
                                    type="button"
                                    color="secondary"
                                    size="sm"
                                    onClick={() => {
                                        setShowAssignPanel(false);
                                        setAssignError(null);
                                    }}
                                >
                                    Hủy
                                </Button>
                                <Button
                                    type="submit"
                                    color="primary"
                                    size="sm"
                                    iconLeading={Users01}
                                    isLoading={assignMutation.isLoading}
                                    isDisabled={eligibleGraders.length === 0 || rows.length === 0}
                                >
                                    Phân công ({selectedGraderIds.length} người)
                                </Button>
                            </div>
                        </form>
                    )}

                    {/* Bộ lọc & tìm kiếm */}
                    {rows.length === 0 ? (
                        <section className="rounded-xl border border-secondary bg-primary">
                            <EmptyState
                                icon={ClipboardCheck}
                                title="Chưa có bài nộp nào để chấm"
                                description="Khi ứng viên nộp bài và bài toán bước vào giai đoạn chấm điểm, danh sách bài nộp sẽ xuất hiện tại đây."
                                action={
                                    <Button color="secondary" size="md" href={`/company/challenges/${challenge.id}`}>
                                        Quay lại bài toán
                                    </Button>
                                }
                            />
                        </section>
                    ) : (
                        <section className="flex flex-col gap-4 rounded-xl border border-secondary bg-primary p-4 sm:p-5">
                            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc bài nộp">
                                    {(
                                        [
                                            { id: "all", label: `Tất cả (${rows.length})` },
                                            {
                                                id: "mine",
                                                label: `Được giao cho tôi (${rows.filter((r) => r.myAssignmentStatus !== null).length})`,
                                            },
                                            { id: "pending", label: `Chờ chấm (${metrics.pendingApps})` },
                                            { id: "graded", label: `Đã chấm (${metrics.gradedApps})` },
                                            { id: "disagreed", label: `Lệch ≥ 3 điểm (${metrics.disagreedApps})` },
                                        ] as { id: ListFilter; label: string }[]
                                    ).map((tab) => (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => setFilter(tab.id)}
                                            aria-pressed={filter === tab.id}
                                            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-brand ${
                                                filter === tab.id
                                                    ? "bg-brand-primary_alt text-brand-secondary ring-1 ring-brand"
                                                    : "bg-secondary text-secondary hover:bg-tertiary"
                                            }`}
                                        >
                                            {tab.label}
                                        </button>
                                    ))}
                                </div>

                                <div className="w-full lg:w-72">
                                    <Input
                                        aria-label="Tìm kiếm bài nộp hoặc người chấm"
                                        placeholder={anonymized ? "Tìm theo mã bài nộp, người chấm..." : "Tìm theo tên, MSSV, người chấm..."}
                                        icon={SearchLg}
                                        value={search}
                                        onChange={setSearch}
                                    />
                                </div>
                            </div>

                            {filteredRows.length === 0 ? (
                                <EmptyState
                                    title="Không có bài nộp phù hợp bộ lọc"
                                    description="Thử xóa từ khóa tìm kiếm hoặc chuyển sang bộ lọc Tất cả."
                                    action={
                                        <Button
                                            color="secondary"
                                            size="sm"
                                            onClick={() => {
                                                setFilter("all");
                                                setSearch("");
                                            }}
                                        >
                                            Xóa bộ lọc
                                        </Button>
                                    }
                                />
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                                        <thead>
                                            <tr className="border-b border-secondary text-xs font-semibold text-tertiary">
                                                <th className="py-3 pr-4">Bài nộp / Ứng viên</th>
                                                <th className="px-4 py-3">Phiên bản & Thời gian</th>
                                                <th className="px-4 py-3">Người chấm được phân công</th>
                                                <th className="px-4 py-3">Tiến độ & Trạng thái</th>
                                                <th className="px-4 py-3">Điểm & Cảnh báo</th>
                                                <th className="py-3 pl-4 text-right">Thao tác</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-secondary">
                                            {filteredRows.map((row) => {
                                                const doneCount = row.assignments.filter((a) => a.status === "DONE").length;
                                                const totalAssign = row.assignments.length;
                                                const hasDisagreement = row.disagreements.length > 0;
                                                const maxDiff = hasDisagreement
                                                    ? Math.max(...row.disagreements.map((d) => d.diff))
                                                    : 0;

                                                return (
                                                    <tr
                                                        key={row.applicationId}
                                                        className={
                                                            hasDisagreement
                                                                ? "bg-error-primary/40 transition hover:bg-error-primary/60"
                                                                : "transition hover:bg-secondary/50"
                                                        }
                                                    >
                                                        <td className="py-3.5 pr-4 align-top">
                                                            <div className="flex flex-col gap-0.5">
                                                                <span className="font-semibold text-primary">
                                                                    {row.studentName ?? row.anonymousCode}
                                                                </span>
                                                                <span className="text-xs text-tertiary">
                                                                    {row.studentName
                                                                        ? `${row.anonymousCode}${row.studentCode ? ` · ${row.studentCode}` : ""}`
                                                                        : "Ứng viên ẩn danh khi chấm"}
                                                                </span>
                                                            </div>
                                                        </td>

                                                        <td className="px-4 py-3.5 align-top">
                                                            <div className="flex flex-col gap-0.5">
                                                                <span className="font-medium text-secondary">
                                                                    Phiên bản v{row.latestVersion}
                                                                </span>
                                                                <span className="tabular text-xs text-tertiary">
                                                                    {formatDateTime(row.submittedAt)}
                                                                </span>
                                                            </div>
                                                        </td>

                                                        <td className="px-4 py-3.5 align-top">
                                                            {row.assignments.length === 0 ? (
                                                                <span className="text-xs text-tertiary">Chưa phân công</span>
                                                            ) : (
                                                                <div className="flex flex-wrap gap-1.5">
                                                                    {row.assignments.map((a) => (
                                                                        <BadgeWithIcon
                                                                            key={a.graderId}
                                                                            size="sm"
                                                                            color={a.status === "DONE" ? "success" : "gray"}
                                                                            iconLeading={a.status === "DONE" ? CheckCircle : Clock}
                                                                        >
                                                                            {a.graderName}
                                                                            {a.graderId === currentUserId ? " (Bạn)" : ""}
                                                                        </BadgeWithIcon>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </td>

                                                        <td className="px-4 py-3.5 align-top">
                                                            <div className="flex flex-col items-start gap-1.5">
                                                                <StatusBadge kind="application" status={row.status} size="sm" />
                                                                <span className="tabular text-xs text-tertiary">
                                                                    {totalAssign > 0
                                                                        ? `${doneCount}/${totalAssign} người đã chấm xong`
                                                                        : "0 lượt phân công"}
                                                                </span>
                                                            </div>
                                                        </td>

                                                        <td className="px-4 py-3.5 align-top">
                                                            <div className="flex flex-col items-start gap-1.5">
                                                                {row.totalScore !== null ? (
                                                                    <span className="tabular text-sm font-semibold text-primary">
                                                                        {formatNumber(row.totalScore, 2)} / 10
                                                                    </span>
                                                                ) : (
                                                                    <span className="text-xs text-tertiary">Chưa có tổng điểm</span>
                                                                )}
                                                                {hasDisagreement && (
                                                                    <div className="flex flex-col gap-0.5">
                                                                        <BadgeWithIcon
                                                                            size="sm"
                                                                            color="error"
                                                                            iconLeading={AlertTriangle}
                                                                        >
                                                                            Lệch {formatNumber(maxDiff, 1)} điểm
                                                                        </BadgeWithIcon>
                                                                        <span className="text-xs text-error-primary">
                                                                            {row.disagreements
                                                                                .map((d) => `${d.criterionName} (${formatNumber(d.diff, 1)})`)
                                                                                .join(", ")}
                                                                        </span>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </td>

                                                        <td className="py-3.5 pl-4 text-right align-top">
                                                            <Link
                                                                href={`/company/challenges/${challenge.id}/grading/${row.applicationId}`}
                                                                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-brand-secondary ring-1 ring-secondary transition hover:bg-brand-primary_alt focus-visible:outline-2 focus-visible:outline-brand"
                                                            >
                                                                {row.myAssignmentStatus === "PENDING" && isGradingStage
                                                                    ? "Chấm bài"
                                                                    : "Xem phiếu"}
                                                                <ArrowRight className="size-4" aria-hidden="true" />
                                                            </Link>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </section>
                    )}
                </>
            )}
        </div>
    );
}
