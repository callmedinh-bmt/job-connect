"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    ArrowLeft,
    Award01,
    Building02,
    CheckCircle,
    Download01,
    File06,
    LinkExternal01,
    PlayCircle,
    ShieldTick,
    XCircle,
} from "@untitledui/icons";
import { Tabs } from "@/components/application/tabs/tabs";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { AiScore } from "@/components/shared/ai-score";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Timeline, type TimelineItem } from "@/components/shared/timeline";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import type { ApplicationStatus, ChallengeStatus, ConsentType, IpOwnership, WorkMode } from "@/modules/common/enums";
import { APPLICATION_STATUS_LABEL, IP_LABEL, WORK_MODE_LABEL } from "@/modules/common/labels";
import type { MatchExplanation } from "@/modules/matching/schema";
import { CountdownBadge } from "./countdown-badge";

export interface ApplicationDetailData {
    id: string;
    challengeId: string;
    status: ApplicationStatus;
    motivation: string;
    cvId: string | null;
    cvCopyName: string | null;
    retainConsent: boolean;
    appliedAt: string;
    shortlistedAt: string | null;
    submittedAt: string | null;
    decidedAt: string | null;
    statusReason: string | null;
    profileSnapshot: Record<string, unknown> | null;
    hasPublishedResult: boolean;
    challenge: {
        id: string;
        title: string;
        status: ChallengeStatus;
        field: string;
        workMode: WorkMode;
        location: string;
        estimatedHours: number;
        ipOwnership: IpOwnership;
        applyDeadline: string | null;
        submitDeadline: string | null;
        companyName: string;
    };
    statusHistory: {
        id: string;
        fromStatus: ApplicationStatus | null;
        toStatus: ApplicationStatus;
        reason: string | null;
        actorName: string | null;
        createdAt: string;
    }[];
    consents: {
        id: string;
        type: ConsentType;
        granted: boolean;
        termsVersion: string;
        grantedAt: string;
    }[];
    aiSnapshot: {
        fitScore: number;
        potentialScore: number | null;
        explanation: MatchExplanation;
        algorithmVersion: number;
        modelVersion: string;
        computedAt: string;
    } | null;
    submissions: {
        version: number;
        submittedAt: string;
        isFinal: boolean;
        repoUrl: string | null;
        demoUrl: string | null;
        videoUrl: string | null;
        notes: string;
        files: { id: string; fileName: string; size: number; kind: string }[];
    }[];
    aiEnabled: boolean;
    serverNowIso: string;
}

const CONSENT_LABEL: Record<ConsentType, string> = {
    DATA_PROCESSING: "Xử lý dữ liệu cá nhân",
    IP_TERMS: "Điều khoản sở hữu bài làm",
    RETAIN_PROFILE: "Cho phép doanh nghiệp lưu hồ sơ",
    SHARE_PREVIOUS_RESULTS: "Chia sẻ kết quả bài làm trước",
    AI_SCORE_VISIBLE: "Hiển thị điểm AI gợi ý",
};

function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildStatusTitle(fromStatus: ApplicationStatus | null, toStatus: ApplicationStatus): string {
    const toLabel = APPLICATION_STATUS_LABEL[toStatus]?.label ?? toStatus;
    if (!fromStatus) return `Tạo đơn: ${toLabel}`;
    const fromLabel = APPLICATION_STATUS_LABEL[fromStatus]?.label ?? fromStatus;
    return `${fromLabel} → ${toLabel}`;
}

export function ApplicationDetailView({ data }: { data: ApplicationDetailData }) {
    const router = useRouter();
    const toast = useToast();
    const [confirmWithdraw, setConfirmWithdraw] = useState(false);
    const [downloadingId, setDownloadingId] = useState<string | null>(null);

    const canWithdraw = data.status === "APPLIED" || data.status === "SHORTLISTED";
    const canWork = data.status === "SHORTLISTED" || data.status === "SUBMITTED";

    const timelineItems: TimelineItem[] = [...data.statusHistory]
        .reverse()
        .map((h) => ({
            id: h.id,
            title: buildStatusTitle(h.fromStatus, h.toStatus),
            actor: h.actorName,
            at: h.createdAt,
            reason: h.reason,
        }));

    const handleWithdraw = async () => {
        try {
            await apiFetch(`/api/v1/applications/${data.id}/withdraw`, { method: "POST" });
            toast.success("Đã rút đơn ứng tuyển.");
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
            throw err;
        }
    };

    const handleSignedDownload = async (kind: "cv" | "submission", id: string) => {
        setDownloadingId(id);
        try {
            const res = await apiFetch<{ url: string }>(
                `/api/v1/files/sign?kind=${encodeURIComponent(kind)}&id=${encodeURIComponent(id)}`,
            );
            if (res?.url) window.open(res.url, "_blank", "noopener,noreferrer");
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setDownloadingId(null);
        }
    };

    const snap = data.profileSnapshot;
    const snapSkills = Array.isArray(snap?.skills) ? (snap.skills as { name?: string; level?: number }[]) : [];

    return (
        <div className="flex flex-col gap-6">
            <div>
                <Link
                    href="/student/applications"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-tertiary transition hover:text-primary"
                >
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    Quay lại danh sách đơn
                </Link>
            </div>

            <PageHeader
                title={data.challenge.title}
                description={`${data.challenge.companyName} · Ứng tuyển lúc ${formatDateTime(data.appliedAt)}`}
                badge={<StatusBadge kind="application" status={data.status} />}
                actions={
                    <>
                        {canWork && (
                            <Button
                                href={`/student/workspace/${data.id}`}
                                color="primary"
                                size="md"
                                iconLeading={PlayCircle}
                            >
                                {data.status === "SHORTLISTED" ? "Vào làm bài" : "Mở không gian làm bài"}
                            </Button>
                        )}
                        {data.hasPublishedResult && (
                            <Button
                                href={`/student/results/${data.id}`}
                                color="secondary"
                                size="md"
                                iconLeading={Award01}
                            >
                                Xem kết quả
                            </Button>
                        )}
                        {canWithdraw && (
                            <Button
                                color="secondary-destructive"
                                size="md"
                                onClick={() => setConfirmWithdraw(true)}
                            >
                                Rút đơn
                            </Button>
                        )}
                    </>
                }
            />

            {data.statusReason && (
                <div
                    role="status"
                    className="rounded-xl border border-secondary bg-secondary px-4 py-3 text-sm text-secondary"
                >
                    <span className="font-semibold text-primary">Lý do cập nhật trạng thái: </span>
                    {data.statusReason}
                </div>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_22rem]">
                {/* Cột chính: Tabs */}
                <div className="min-w-0 rounded-xl bg-primary p-5 ring-1 ring-secondary">
                    <Tabs defaultSelectedKey="timeline">
                        <Tabs.List type="underline" size="sm" className="mb-5">
                            <Tabs.Item id="timeline" label="Dòng thời gian" badge={timelineItems.length} />
                            <Tabs.Item id="profile" label="Hồ sơ lúc ứng tuyển" />
                            <Tabs.Item id="submissions" label="Bài nộp" badge={data.submissions.length || undefined} />
                        </Tabs.List>

                        <Tabs.Panel id="timeline">
                            <Timeline items={timelineItems} label="Lịch sử trạng thái đơn ứng tuyển" />
                        </Tabs.Panel>

                        <Tabs.Panel id="profile" className="flex flex-col gap-5">
                            <section className="flex flex-col gap-2">
                                <h2 className="text-sm font-semibold text-primary">Thư động lực</h2>
                                {data.motivation ? (
                                    <p className="whitespace-pre-wrap text-sm text-secondary">{data.motivation}</p>
                                ) : (
                                    <p className="text-sm text-tertiary">Không có ghi chú động lực kèm đơn.</p>
                                )}
                            </section>

                            <section className="flex flex-col gap-2 border-t border-secondary pt-4">
                                <h2 className="text-sm font-semibold text-primary">CV đính kèm</h2>
                                {data.cvCopyName ? (
                                    <div className="flex items-center justify-between gap-3 rounded-lg bg-secondary px-3.5 py-2.5">
                                        <div className="flex min-w-0 items-center gap-2.5">
                                            <File06 className="size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                            <span className="truncate text-sm font-medium text-primary">
                                                {data.cvCopyName}
                                            </span>
                                        </div>
                                        {data.cvId && (
                                            <Button
                                                color="secondary"
                                                size="sm"
                                                iconLeading={Download01}
                                                isLoading={downloadingId === data.cvId}
                                                onClick={() => handleSignedDownload("cv", data.cvId!)}
                                            >
                                                Tải CV
                                            </Button>
                                        )}
                                    </div>
                                ) : (
                                    <p className="text-sm text-tertiary">Không đính kèm CV.</p>
                                )}
                            </section>

                            {snap && (
                                <section className="flex flex-col gap-3 border-t border-secondary pt-4">
                                    <h2 className="text-sm font-semibold text-primary">Bản chụp hồ sơ lúc ứng tuyển</h2>
                                    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        {typeof snap.fullName === "string" && (
                                            <div>
                                                <dt className="text-xs text-tertiary">Họ và tên</dt>
                                                <dd className="text-sm font-medium text-primary">{snap.fullName}</dd>
                                            </div>
                                        )}
                                        {typeof snap.studentCode === "string" && (
                                            <div>
                                                <dt className="text-xs text-tertiary">Mã sinh viên</dt>
                                                <dd className="tabular text-sm font-medium text-primary">
                                                    {snap.studentCode}
                                                </dd>
                                            </div>
                                        )}
                                        {typeof snap.majorName === "string" && (
                                            <div>
                                                <dt className="text-xs text-tertiary">Chuyên ngành</dt>
                                                <dd className="text-sm font-medium text-primary">{snap.majorName}</dd>
                                            </div>
                                        )}
                                        {snap.gpa !== undefined && snap.gpa !== null && (
                                            <div>
                                                <dt className="text-xs text-tertiary">GPA</dt>
                                                <dd className="tabular text-sm font-medium text-primary">
                                                    {formatNumber(Number(snap.gpa), 2)}
                                                </dd>
                                            </div>
                                        )}
                                    </dl>
                                    {snapSkills.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5">
                                            {snapSkills.map((s, idx) => (
                                                <Badge key={`${s.name ?? idx}-${idx}`} color="gray" size="sm">
                                                    {s.name ?? "Kỹ năng"}
                                                </Badge>
                                            ))}
                                        </div>
                                    )}
                                </section>
                            )}
                        </Tabs.Panel>

                        <Tabs.Panel id="submissions" className="flex flex-col gap-4">
                            {data.submissions.length === 0 ? (
                                <p className="py-4 text-sm text-tertiary">
                                    Chưa có phiên bản bài nộp nào.{" "}
                                    {canWork && (
                                        <Link
                                            href={`/student/workspace/${data.id}`}
                                            className="font-semibold text-brand-secondary hover:underline"
                                        >
                                            Vào không gian làm bài
                                        </Link>
                                    )}
                                </p>
                            ) : (
                                <ul className="flex flex-col gap-3">
                                    {[...data.submissions].reverse().map((sub) => (
                                        <li
                                            key={sub.version}
                                            className="flex flex-col gap-3 rounded-lg bg-secondary/50 p-4 ring-1 ring-secondary"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <span className="tabular text-sm font-semibold text-primary">
                                                        Phiên bản v{sub.version}
                                                    </span>
                                                    {sub.isFinal && (
                                                        <Badge color="brand" size="sm">
                                                            Bản đang được chấm
                                                        </Badge>
                                                    )}
                                                </div>
                                                <span className="tabular text-xs text-tertiary">
                                                    {formatDateTime(sub.submittedAt)}
                                                </span>
                                            </div>
                                            <div className="flex flex-wrap gap-3 text-sm">
                                                {sub.repoUrl && (
                                                    <a
                                                        href={sub.repoUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex items-center gap-1 font-medium text-brand-secondary hover:underline"
                                                    >
                                                        Mã nguồn Git
                                                        <LinkExternal01 className="size-3.5" aria-hidden="true" />
                                                    </a>
                                                )}
                                                {sub.demoUrl && (
                                                    <a
                                                        href={sub.demoUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex items-center gap-1 font-medium text-brand-secondary hover:underline"
                                                    >
                                                        Bản demo
                                                        <LinkExternal01 className="size-3.5" aria-hidden="true" />
                                                    </a>
                                                )}
                                                {sub.videoUrl && (
                                                    <a
                                                        href={sub.videoUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex items-center gap-1 font-medium text-brand-secondary hover:underline"
                                                    >
                                                        Video trình bày
                                                        <LinkExternal01 className="size-3.5" aria-hidden="true" />
                                                    </a>
                                                )}
                                            </div>
                                            {sub.notes && (
                                                <p className="whitespace-pre-wrap text-sm text-secondary">{sub.notes}</p>
                                            )}
                                            {sub.files.length > 0 && (
                                                <ul className="flex flex-col gap-1.5">
                                                    {sub.files.map((f) => (
                                                        <li
                                                            key={f.id}
                                                            className="flex items-center justify-between gap-2 rounded-md bg-primary px-3 py-2 text-xs ring-1 ring-secondary"
                                                        >
                                                            <span className="truncate font-medium text-primary">
                                                                {f.fileName} ({formatFileSize(f.size)})
                                                            </span>
                                                            <Button
                                                                color="tertiary"
                                                                size="sm"
                                                                iconLeading={Download01}
                                                                isLoading={downloadingId === f.id}
                                                                onClick={() => handleSignedDownload("submission", f.id)}
                                                            >
                                                                Tải
                                                            </Button>
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Tabs.Panel>
                    </Tabs>
                </div>

                {/* Cột bên: Bài toán, Điều khoản, Điểm AI snapshot */}
                <aside className="flex flex-col gap-5">
                    <section className="flex flex-col gap-3 rounded-xl bg-primary p-5 ring-1 ring-secondary">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-sm font-semibold text-primary">Thông tin bài toán</h2>
                            <StatusBadge kind="challenge" status={data.challenge.status} size="sm" />
                        </div>
                        <div className="flex items-center gap-2 text-sm text-secondary">
                            <Building02 className="size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                            <span>{data.challenge.companyName}</span>
                        </div>
                        <dl className="flex flex-col gap-2 border-t border-secondary pt-3 text-sm">
                            <div className="flex justify-between gap-2">
                                <dt className="text-tertiary">Lĩnh vực</dt>
                                <dd className="font-medium text-primary">{data.challenge.field}</dd>
                            </div>
                            <div className="flex justify-between gap-2">
                                <dt className="text-tertiary">Hình thức</dt>
                                <dd className="font-medium text-primary">
                                    {WORK_MODE_LABEL[data.challenge.workMode] ?? data.challenge.workMode}
                                </dd>
                            </div>
                            <div className="flex justify-between gap-2">
                                <dt className="text-tertiary">Sở hữu bài làm</dt>
                                <dd className="text-right font-medium text-primary">
                                    {IP_LABEL[data.challenge.ipOwnership] ?? data.challenge.ipOwnership}
                                </dd>
                            </div>
                            <div className="flex justify-between gap-2">
                                <dt className="text-tertiary">Hạn nộp bài</dt>
                                <dd className="tabular text-right font-medium text-primary">
                                    {formatDateTime(data.challenge.submitDeadline)}
                                </dd>
                            </div>
                        </dl>
                        {canWork && data.challenge.submitDeadline && (
                            <CountdownBadge
                                deadlineIso={data.challenge.submitDeadline}
                                serverNowIso={data.serverNowIso}
                                prefix="Hạn nộp"
                            />
                        )}
                        <Link
                            href={`/challenges/${data.challenge.id}`}
                            className="inline-flex items-center gap-1 text-sm font-semibold text-brand-secondary hover:underline"
                        >
                            Xem đề bài chi tiết
                            <LinkExternal01 className="size-3.5" aria-hidden="true" />
                        </Link>
                    </section>

                    <section className="flex flex-col gap-3 rounded-xl bg-primary p-5 ring-1 ring-secondary">
                        <div className="flex items-center gap-2">
                            <ShieldTick className="size-4 text-fg-quaternary" aria-hidden="true" />
                            <h2 className="text-sm font-semibold text-primary">Điều khoản đã đồng ý</h2>
                        </div>
                        {data.consents.length === 0 ? (
                            <p className="text-xs text-tertiary">Chưa ghi nhận bản ghi điều khoản.</p>
                        ) : (
                            <ul className="flex flex-col divide-y divide-secondary">
                                {data.consents.map((c) => (
                                    <li key={c.id} className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0">
                                        <div className="flex items-start justify-between gap-2">
                                            <span className="text-xs font-medium text-primary">
                                                {CONSENT_LABEL[c.type] ?? c.type}
                                            </span>
                                            {c.granted ? (
                                                <span className="inline-flex items-center gap-1 text-xs font-medium text-fg-success-secondary">
                                                    <CheckCircle className="size-3.5" aria-hidden="true" />
                                                    Đồng ý
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 text-xs font-medium text-tertiary">
                                                    <XCircle className="size-3.5" aria-hidden="true" />
                                                    Không chọn
                                                </span>
                                            )}
                                        </div>
                                        <p className="tabular text-xs text-tertiary">
                                            Phiên bản {c.termsVersion} · {formatDateTime(c.grantedAt)}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    <section className="flex flex-col gap-3 rounded-xl bg-primary p-5 ring-1 ring-secondary">
                        <h2 className="text-sm font-semibold text-primary">Điểm AI lưu lúc ứng tuyển</h2>
                        {!data.aiEnabled ? (
                            <AiScore score={null} status="disabled" />
                        ) : data.aiSnapshot ? (
                            <div className="flex flex-col gap-3">
                                <AiScore
                                    score={data.aiSnapshot.fitScore}
                                    potential={data.aiSnapshot.potentialScore}
                                    explanation={data.aiSnapshot.explanation}
                                />
                                <div className="flex flex-col gap-1 border-t border-secondary pt-3 text-xs text-tertiary">
                                    <p className="tabular">
                                        Thuật toán: <span className="font-medium text-secondary">v{data.aiSnapshot.algorithmVersion}</span>
                                        {" · "}Mô hình: <span className="font-medium text-secondary">{data.aiSnapshot.modelVersion}</span>
                                    </p>
                                    <p className="tabular">
                                        Thời điểm tính: {formatDateTime(data.aiSnapshot.computedAt)}
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <AiScore score={null} status="computing" />
                        )}
                    </section>
                </aside>
            </div>

            <ConfirmDialog
                isOpen={confirmWithdraw}
                onOpenChange={setConfirmWithdraw}
                title="Xác nhận rút đơn ứng tuyển"
                description={
                    <p>
                        Bạn chắc chắn muốn rút đơn khỏi bài toán <strong>{data.challenge.title}</strong>? Thao tác này
                        không thể hoàn tác.
                    </p>
                }
                confirmLabel="Rút đơn"
                destructive
                onConfirm={handleWithdraw}
            />
        </div>
    );
}
