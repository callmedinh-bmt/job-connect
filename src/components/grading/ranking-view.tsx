"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    AlertTriangle,
    Award01,
    Calendar,
    CheckCircle,
    Clock,
    InfoCircle,
    Send01,
    UserCheck01,
} from "@untitledui/icons";
import { Badge, BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError, useApiMutation } from "@/components/shared/use-api";
import { formatDateTime, formatNumber, timeLeft } from "@/lib/datetime";
import { AppealsSection } from "./appeals-section";
import { ChallengeSubnav } from "./challenge-subnav";
import type { RankingPageData } from "./types";

export function RankingView({ data }: { data: RankingPageData }) {
    const router = useRouter();
    const toast = useToast();

    const [checkedIds, setCheckedIds] = useState<string[]>([]);
    const [feedbackByApp, setFeedbackByApp] = useState<Record<string, string>>(() =>
        Object.fromEntries(data.rows.map((r) => [r.applicationId, r.feedback])),
    );
    const [publishDialogOpen, setPublishDialogOpen] = useState(false);
    const [selectingSingleId, setSelectingSingleId] = useState<string | null>(null);

    const selectMutation = useApiMutation<{ applicationIds: string[] }, { selected: number }>(
        `/api/v1/grading/challenges/${data.challenge.id}/select`,
        "POST",
    );

    const isGrading = data.challenge.status === "GRADING";
    const isClosed = data.challenge.status === "CLOSED";
    const remainingSlots = Math.max(0, data.challenge.positions - data.selectedCount);

    const nowDate = useMemo(() => new Date(data.serverNowIso), [data.serverNowIso]);
    const dueMs = data.challenge.resultsDueAt ? Date.parse(data.challenge.resultsDueAt) : null;
    const isOverdue = dueMs !== null && !isClosed && dueMs <= nowDate.getTime();
    const dueLeftText = data.challenge.resultsDueAt ? timeLeft(data.challenge.resultsDueAt, nowDate) : null;

    const canPublish =
        data.canWrite && isGrading && data.pendingGradingCount === 0 && data.rows.length > 0;

    const openAppealsCount = data.appeals.filter((a) => a.status === "OPEN").length;

    const handleToggleCheck = (appId: string, checked: boolean) => {
        setCheckedIds((prev) => {
            if (checked) {
                if (prev.includes(appId)) return prev;
                if (prev.length >= remainingSlots) {
                    toast.error(`Chỉ còn ${remainingSlots} suất trống, không thể chọn vượt quá ${data.challenge.positions} vị trí.`);
                    return prev;
                }
                return [...prev, appId];
            }
            return prev.filter((id) => id !== appId);
        });
    };

    const handleSelectBulk = async () => {
        if (checkedIds.length === 0) return;
        try {
            const res = await selectMutation.run({ applicationIds: checkedIds });
            if (res) {
                toast.success(`Đã chọn ${res.selected} ứng viên.`);
                setCheckedIds([]);
                router.refresh();
            }
        } catch (err) {
            toast.error(describeError(err));
        }
    };

    const handleSelectSingle = async (appId: string) => {
        if (remainingSlots <= 0) {
            toast.error(`Đã đủ ${data.challenge.positions} suất được chọn.`);
            return;
        }
        setSelectingSingleId(appId);
        try {
            await apiFetch(`/api/v1/grading/challenges/${data.challenge.id}/select`, {
                method: "POST",
                body: { applicationIds: [appId] },
            });
            toast.success("Đã chọn ứng viên.");
            setCheckedIds((prev) => prev.filter((id) => id !== appId));
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setSelectingSingleId(null);
        }
    };

    const handleConfirmPublish = async () => {
        const cleanFeedback: Record<string, string> = {};
        for (const row of data.rows) {
            const text = (feedbackByApp[row.applicationId] ?? "").trim();
            if (text) cleanFeedback[row.applicationId] = text;
        }
        const res = await apiFetch<{ published: number }>(
            `/api/v1/grading/challenges/${data.challenge.id}/publish`,
            {
                method: "POST",
                body: { feedback: cleanFeedback },
            },
        );
        toast.success(`Đã công bố kết quả cho ${res.published} bài nộp.`);
        router.refresh();
    };

    return (
        <div className="flex flex-col gap-6">
            <ChallengeSubnav challenge={data.challenge} active="ranking" />

            <PageHeader
                title="Bảng xếp hạng & Công bố kết quả"
                description="Xếp hạng ứng viên hoàn toàn dựa trên điểm chấm của người chấm, chọn ứng viên và công bố kết quả."
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            color="secondary"
                            size="md"
                            iconLeading={Calendar}
                            href={`/company/challenges/${data.challenge.id}/interviews`}
                        >
                            Lịch phỏng vấn
                        </Button>
                        {data.canWrite && isGrading && (
                            <Button
                                color="primary"
                                size="md"
                                iconLeading={Send01}
                                isDisabled={!canPublish}
                                onClick={() => setPublishDialogOpen(true)}
                            >
                                Công bố kết quả
                            </Button>
                        )}
                    </div>
                }
            />

            {/* Nhắc hạn công bố 14 ngày sau hạn nộp */}
            {isClosed && data.challenge.resultsPublishedAt ? (
                <div className="flex items-start gap-3 rounded-xl border border-secondary bg-primary p-4">
                    <CheckCircle className="mt-0.5 size-5 shrink-0 text-fg-success-secondary" aria-hidden="true" />
                    <div className="text-sm">
                        <p className="font-semibold text-primary">
                            Kết quả đã được công bố lúc {formatDateTime(data.challenge.resultsPublishedAt)}
                        </p>
                        <p className="text-tertiary">
                            Toàn bộ sinh viên đã nộp bài đều đã nhận được thông báo điểm chi tiết, thứ hạng và nhận xét.
                        </p>
                    </div>
                </div>
            ) : data.challenge.resultsDueAt ? (
                <div
                    role={isOverdue ? "alert" : "status"}
                    className={`flex flex-col gap-2 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                        isOverdue ? "border-error bg-error-primary" : "border-secondary bg-primary"
                    }`}
                >
                    <div className="flex items-start gap-3">
                        {isOverdue ? (
                            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-fg-error-primary" aria-hidden="true" />
                        ) : (
                            <Clock className="mt-0.5 size-5 shrink-0 text-fg-brand-primary" aria-hidden="true" />
                        )}
                        <div className="text-sm">
                            <p className={`font-semibold ${isOverdue ? "text-error-primary" : "text-primary"}`}>
                                {isOverdue
                                    ? `Đã quá hạn công bố kết quả (${data.deadlineDays} ngày sau hạn nộp)`
                                    : `Hạn công bố kết quả (${data.deadlineDays} ngày sau hạn nộp): ${formatDateTime(data.challenge.resultsDueAt)}`}
                            </p>
                            <p className="text-secondary">
                                {isOverdue
                                    ? `Hạn công bố là ${formatDateTime(data.challenge.resultsDueAt)}. Vui lòng hoàn tất chấm và công bố sớm nhất để đảm bảo cam kết với sinh viên.`
                                    : `Thời gian còn lại: ${dueLeftText}.`}
                            </p>
                        </div>
                    </div>
                    {data.pendingGradingCount > 0 && (
                        <Button
                            color="secondary"
                            size="sm"
                            href={`/company/challenges/${data.challenge.id}/grading`}
                        >
                            Còn {data.pendingGradingCount} bài chưa chấm xong
                        </Button>
                    )}
                </div>
            ) : null}

            {/* Thống kê nhanh */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                    label="Bài đã xếp hạng"
                    value={data.rows.length}
                    icon={Award01}
                    hint={`Trên tổng ${data.totalSubmittedCount} bài đã nộp`}
                />
                <StatCard
                    label="Suất đã chọn"
                    value={`${data.selectedCount}/${data.challenge.positions}`}
                    icon={UserCheck01}
                    hint={
                        remainingSlots > 0
                            ? `Còn lại ${remainingSlots} suất có thể chọn`
                            : "Đã chọn đủ số suất vị trí"
                    }
                />
                <StatCard
                    label="Chưa chấm xong"
                    value={data.pendingGradingCount}
                    icon={Clock}
                    hint={
                        data.pendingGradingCount === 0
                            ? "Đủ điều kiện công bố kết quả"
                            : "Phải bằng 0 mới được công bố"
                    }
                />
                <StatCard
                    label="Yêu cầu phúc tra"
                    value={data.appeals.length}
                    icon={InfoCircle}
                    hint={openAppealsCount > 0 ? `${openAppealsCount} yêu cầu chờ trả lời` : "Không có yêu cầu chờ xử lý"}
                />
            </div>

            {/* Ghi chú giải thích cách tính & xử lý bằng điểm (không dùng điểm AI) */}
            <aside className="flex items-start gap-3 rounded-xl border border-secondary bg-secondary p-4 text-sm text-secondary">
                <InfoCircle className="mt-0.5 size-5 shrink-0 text-fg-brand-primary" aria-hidden="true" />
                <div className="flex flex-col gap-1">
                    <p className="font-semibold text-primary">Quy tắc tính điểm & xếp hạng</p>
                    <p>
                        <strong>Tổng điểm</strong> = Σ(trọng số × điểm trung bình từng tiêu chí) / 100, làm tròn 2 chữ số thập phân.
                        {" "}
                        <strong>Xử lý bằng điểm:</strong> so điểm trung bình ở tiêu chí có trọng số cao hơn trước (nếu cùng trọng số thì theo thứ tự tiêu chí), sau đó ưu tiên bài nộp sớm hơn.
                    </p>
                    <p className="text-xs text-tertiary">
                        Bảng xếp hạng chỉ sử dụng điểm do người chấm đánh giá, tuyệt đối không cộng hoặc hiển thị điểm gợi ý AI.
                    </p>
                </div>
            </aside>

            {/* Thanh chọn ứng viên hàng loạt */}
            {data.canWrite && isGrading && data.rows.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-secondary bg-primary px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium text-primary">
                            Suất tuyển: <strong className="tabular">{data.selectedCount}/{data.challenge.positions}</strong>
                        </span>
                        <span className="text-tertiary">·</span>
                        <span className="text-tertiary">
                            Đang đánh dấu: <strong className="tabular text-primary">{checkedIds.length}</strong> (tối đa chọn thêm {remainingSlots})
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        {checkedIds.length > 0 && (
                            <Button color="secondary" size="sm" onClick={() => setCheckedIds([])}>
                                Bỏ chọn
                            </Button>
                        )}
                        <Button
                            color="primary"
                            size="sm"
                            iconLeading={UserCheck01}
                            isLoading={selectMutation.isLoading}
                            isDisabled={checkedIds.length === 0}
                            onClick={() => void handleSelectBulk()}
                        >
                            Chọn ứng viên ({checkedIds.length})
                        </Button>
                    </div>
                </div>
            )}

            {/* Bảng xếp hạng */}
            <section aria-label="Bảng xếp hạng bài nộp" className="rounded-xl border border-secondary bg-primary">
                {data.rows.length === 0 ? (
                    <EmptyState
                        icon={Award01}
                        title="Chưa có bài nộp nào được chấm xong"
                        description="Khi các người chấm hoàn tất phiếu chấm cho từng bài nộp, bảng xếp hạng sẽ tự động cập nhật tại đây."
                        action={
                            <Button
                                color="secondary"
                                size="md"
                                href={`/company/challenges/${data.challenge.id}/grading`}
                            >
                                Đi tới danh sách chấm bài
                            </Button>
                        }
                    />
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[960px] border-collapse text-left text-sm">
                            <thead>
                                <tr className="border-b border-secondary text-xs font-semibold text-tertiary">
                                    {data.canWrite && isGrading && <th className="w-10 py-3 pl-4 pr-2" aria-label="Chọn" />}
                                    <th className="py-3 px-3">Hạng</th>
                                    <th className="py-3 px-3">Ứng viên</th>
                                    <th className="py-3 px-3 text-right">Tổng điểm</th>
                                    {data.criteria.map((c) => (
                                        <th key={c.id} className="py-3 px-3 text-right">
                                            <span className="block max-w-28 truncate" title={c.name}>
                                                {c.name}
                                            </span>
                                            <span className="text-[11px] font-normal text-quaternary">
                                                ({c.weight}%)
                                            </span>
                                        </th>
                                    ))}
                                    <th className="py-3 px-3">Trạng thái</th>
                                    <th className="py-3 px-3 min-w-56">Nhận xét công bố</th>
                                    <th className="py-3 pl-3 pr-4 text-right">Thao tác</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-secondary">
                                {data.rows.map((row) => {
                                    const canSelectRow =
                                        data.canWrite &&
                                        isGrading &&
                                        (row.status === "GRADED" || row.status === "INTERVIEW");
                                    const isChecked = checkedIds.includes(row.applicationId);
                                    const disableCheck =
                                        !canSelectRow || (!isChecked && checkedIds.length >= remainingSlots);
                                    const canScheduleInterview =
                                        data.canWrite &&
                                        isGrading &&
                                        (row.status === "GRADED" || row.status === "INTERVIEW") &&
                                        !row.activeInterview;

                                    return (
                                        <tr key={row.applicationId} className="transition hover:bg-secondary/50">
                                            {data.canWrite && isGrading && (
                                                <td className="py-3.5 pl-4 pr-2 align-top">
                                                    <Checkbox
                                                        isSelected={isChecked}
                                                        isDisabled={disableCheck}
                                                        onChange={(val) => handleToggleCheck(row.applicationId, val)}
                                                        aria-label={`Chọn ứng viên ${row.studentName}`}
                                                    />
                                                </td>
                                            )}

                                            <td className="py-3.5 px-3 align-top">
                                                <Badge
                                                    size="sm"
                                                    type="pill-color"
                                                    color={row.rank <= data.challenge.positions ? "brand" : "gray"}
                                                >
                                                    #{row.rank}
                                                </Badge>
                                            </td>

                                            <td className="py-3.5 px-3 align-top">
                                                <div className="flex flex-col gap-0.5">
                                                    <span className="font-semibold text-primary">
                                                        {row.studentName}
                                                    </span>
                                                    <span className="text-xs text-tertiary">
                                                        {row.studentCode ?? "Chưa có MSSV"} · Nộp {formatDateTime(row.submittedAt)}
                                                    </span>
                                                    <span className="text-xs text-quaternary">
                                                        {row.gradersCount} người chấm
                                                    </span>
                                                    {row.disagreements.length > 0 && (
                                                        <BadgeWithIcon
                                                            size="sm"
                                                            color="error"
                                                            iconLeading={AlertTriangle}
                                                        >
                                                            Lệch ≥ 3 điểm
                                                        </BadgeWithIcon>
                                                    )}
                                                </div>
                                            </td>

                                            <td className="py-3.5 px-3 text-right align-top">
                                                <span className="tabular text-md font-semibold text-primary">
                                                    {formatNumber(row.total, 2)}
                                                </span>
                                            </td>

                                            {data.criteria.map((c) => {
                                                const val = row.perCriterion[c.id];
                                                return (
                                                    <td
                                                        key={c.id}
                                                        className="tabular py-3.5 px-3 text-right align-top text-secondary"
                                                    >
                                                        {val !== undefined ? formatNumber(val, 2) : "—"}
                                                    </td>
                                                );
                                            })}

                                            <td className="py-3.5 px-3 align-top">
                                                <div className="flex flex-col items-start gap-1">
                                                    <StatusBadge kind="application" status={row.status} size="sm" />
                                                    {row.activeInterview && (
                                                        <span className="tabular text-xs text-tertiary">
                                                            PV: {formatDateTime(row.activeInterview.scheduledAt)}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>

                                            <td className="py-3.5 px-3 align-top">
                                                {data.canWrite && isGrading ? (
                                                    <textarea
                                                        aria-label={`Nhận xét công bố cho ${row.studentName}`}
                                                        rows={2}
                                                        maxLength={1500}
                                                        value={feedbackByApp[row.applicationId] ?? ""}
                                                        onChange={(e) =>
                                                            setFeedbackByApp((prev) => ({
                                                                ...prev,
                                                                [row.applicationId]: e.target.value,
                                                            }))
                                                        }
                                                        placeholder="Nhập nhận xét gửi sinh viên khi công bố..."
                                                        className="w-full rounded-lg bg-primary px-2.5 py-1.5 text-xs text-primary ring-1 ring-primary ring-inset outline-hidden placeholder:text-placeholder focus-visible:ring-2 focus-visible:ring-brand"
                                                    />
                                                ) : (
                                                    <p className="whitespace-pre-wrap text-xs text-secondary">
                                                        {row.feedback || "—"}
                                                    </p>
                                                )}
                                            </td>

                                            <td className="py-3.5 pl-3 pr-4 text-right align-top">
                                                <div className="flex flex-col items-end gap-1.5">
                                                    <Link
                                                        href={`/company/challenges/${data.challenge.id}/grading/${row.applicationId}`}
                                                        className="text-xs font-semibold text-brand-secondary hover:underline"
                                                    >
                                                        Xem bài chấm
                                                    </Link>
                                                    {canSelectRow && remainingSlots > 0 && (
                                                        <Button
                                                            color="secondary"
                                                            size="sm"
                                                            isLoading={selectingSingleId === row.applicationId}
                                                            onClick={() => void handleSelectSingle(row.applicationId)}
                                                        >
                                                            Chọn
                                                        </Button>
                                                    )}
                                                    {canScheduleInterview && (
                                                        <Link
                                                            href={`/company/challenges/${data.challenge.id}/interviews?applicationId=${row.applicationId}`}
                                                            className="inline-flex items-center gap-1 text-xs font-medium text-secondary hover:text-primary"
                                                        >
                                                            <Calendar className="size-3.5" aria-hidden="true" />
                                                            Xếp lịch PV
                                                        </Link>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {/* Phần xử lý phúc tra */}
            <AppealsSection appeals={data.appeals} />

            {/* Hộp thoại xác nhận công bố kết quả */}
            <ConfirmDialog
                isOpen={publishDialogOpen}
                onOpenChange={setPublishDialogOpen}
                destructive
                title="Công bố kết quả cho tất cả ứng viên?"
                description={
                    <div className="flex flex-col gap-2">
                        <p>
                            Kết quả sẽ được công bố đồng thời cho <strong>TẤT CẢ {data.totalSubmittedCount} ứng viên đã nộp bài</strong> (gồm điểm từng tiêu chí, tổng điểm, thứ hạng và nhận xét bạn đã nhập).
                        </p>
                        <p>
                            Hiện bạn đã chọn <strong>{data.selectedCount}/{data.challenge.positions}</strong> suất. Các ứng viên chưa được chọn sẽ tự động chuyển sang trạng thái <strong>Không được chọn</strong> và bài toán sẽ đóng.
                        </p>
                        <p className="font-semibold text-error-primary">
                            Hành động này không thể hoàn tác.
                        </p>
                        {data.challenge.resultsDueAt && (
                            <p className="text-xs text-tertiary">
                                Hạn công bố ({data.deadlineDays} ngày sau hạn nộp):{" "}
                                {formatDateTime(data.challenge.resultsDueAt)} ({dueLeftText}).
                            </p>
                        )}
                    </div>
                }
                confirmLabel="Công bố kết quả ngay"
                onConfirm={handleConfirmPublish}
            />
        </div>
    );
}
