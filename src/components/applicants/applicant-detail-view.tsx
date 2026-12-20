"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    ArrowLeft,
    CheckCircle,
    Download01,
    Eye,
    File06,
    LinkExternal01,
    Lock01,
    XCircle,
} from "@untitledui/icons";
import { Tabs } from "@/components/application/tabs/tabs";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Timeline, type TimelineItem } from "@/components/shared/timeline";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import type { ApplicationStatus } from "@/modules/common/enums";
import { APPLICATION_STATUS_LABEL, PROJECT_KIND_LABEL } from "@/modules/common/labels";
import { AiExplainContent } from "./ai-explain-content";
import { CvViewerDrawer, type CvViewerTarget } from "./cv-viewer-drawer";
import { RejectApplicantsModal } from "./reject-applicants-modal";
import { fitScoreLabel, formatFileSize, type ApplicantDetailPageData } from "./types";

function buildStatusTitle(fromStatus: ApplicationStatus | null, toStatus: ApplicationStatus): string {
    const toLabel = APPLICATION_STATUS_LABEL[toStatus]?.label ?? toStatus;
    if (!fromStatus) return `Nộp đơn: ${toLabel}`;
    const fromLabel = APPLICATION_STATUS_LABEL[fromStatus]?.label ?? fromStatus;
    return `${fromLabel} → ${toLabel}`;
}

export function ApplicantDetailView({ data }: { data: ApplicantDetailPageData }) {
    const router = useRouter();
    const toast = useToast();
    const [cvTarget, setCvTarget] = useState<CvViewerTarget | null>(null);
    const [confirmShortlist, setConfirmShortlist] = useState(false);
    const [rejectOpen, setRejectOpen] = useState(false);
    const [downloadingId, setDownloadingId] = useState<string | null>(null);

    const canDecide = data.canWrite && data.status === "APPLIED";
    const canShortlistPhase = data.challenge.status === "OPEN" || data.challenge.status === "SCREENING";
    const canShortlist = canDecide && canShortlistPhase && data.challenge.slotsLeft > 0;

    const challengeSkillIds = new Set(data.challenge.skills.map((s) => s.skillId));

    const timelineItems: TimelineItem[] = [...data.statusHistory]
        .reverse()
        .map((h) => ({
            id: h.id,
            title: buildStatusTitle(h.fromStatus, h.toStatus),
            actor: h.actorName,
            at: h.createdAt,
            reason: h.reason,
        }));

    const handleShortlist = async () => {
        try {
            await apiFetch(`/api/v1/applications/challenge/${data.challengeId}/shortlist`, {
                method: "POST",
                body: { applicationIds: [data.id] },
            });
            toast.success("Đã chọn ứng viên vào vòng làm bài.");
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

    const openCvDrawer = () => {
        setCvTarget({
            studentName: data.student.fullName,
            studentCode: data.snapshot.studentCode,
            cvId: data.cvId,
            cvCopyName: data.cvCopyName,
            motivation: data.motivation,
            skills: data.snapshot.skills.map((s) => ({ name: s.name, level: s.level })),
        });
    };

    return (
        <div className="flex flex-col gap-6">
            <div>
                <Link
                    href={`/company/challenges/${data.challengeId}/applicants`}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-tertiary transition hover:text-primary"
                >
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    Quay lại danh sách ứng viên
                </Link>
            </div>

            <PageHeader
                title={data.student.fullName}
                description={
                    <span className="tabular">
                        {data.snapshot.studentCode ? `Mã SV: ${data.snapshot.studentCode} · ` : ""}
                        Bài toán: {data.challenge.title} · Nộp đơn lúc {formatDateTime(data.appliedAt)}
                    </span>
                }
                badge={<StatusBadge kind="application" status={data.status} />}
                actions={
                    canDecide ? (
                        <>
                            {canShortlistPhase && (
                                <Button
                                    type="button"
                                    color="primary"
                                    size="md"
                                    iconLeading={CheckCircle}
                                    isDisabled={!canShortlist}
                                    onClick={() => setConfirmShortlist(true)}
                                >
                                    {data.challenge.slotsLeft > 0 ? "Chọn vào vòng làm bài" : "Đã hết suất làm bài"}
                                </Button>
                            )}
                            <Button
                                type="button"
                                color="secondary-destructive"
                                size="md"
                                iconLeading={XCircle}
                                onClick={() => setRejectOpen(true)}
                            >
                                Loại hồ sơ
                            </Button>
                        </>
                    ) : undefined
                }
            />

            {data.statusReason && (
                <div role="status" className="rounded-xl border border-secondary bg-secondary px-4 py-3 text-sm text-secondary">
                    <span className="font-semibold text-primary">Lý do cập nhật trạng thái: </span>
                    {data.statusReason}
                </div>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_21rem]">
                {/* Cột chính: 4 tab Hồ sơ / Bài nộp / Điểm AI / Lịch sử trạng thái */}
                <div className="min-w-0 rounded-xl bg-primary p-5 ring-1 ring-secondary">
                    <Tabs defaultSelectedKey="profile">
                        <Tabs.List type="underline" size="sm" className="mb-5">
                            <Tabs.Item id="profile" label="Hồ sơ" />
                            <Tabs.Item
                                id="submissions"
                                label="Bài nộp"
                                badge={data.submissions.length || undefined}
                            />
                            <Tabs.Item id="ai" label="Điểm AI" />
                            <Tabs.Item id="history" label="Lịch sử trạng thái" badge={timelineItems.length} />
                        </Tabs.List>

                        {/* Tab 1: Hồ sơ */}
                        <Tabs.Panel id="profile" className="flex flex-col gap-5">
                            {/* Thông tin liên hệ */}
                            <section className="flex flex-col gap-2">
                                <h2 className="text-sm font-semibold text-primary">Thông tin liên hệ</h2>
                                {data.student.email || data.student.phone ? (
                                    <dl className="grid grid-cols-1 gap-3 rounded-lg bg-secondary/40 p-3.5 sm:grid-cols-2">
                                        <div>
                                            <dt className="text-xs text-tertiary">Email</dt>
                                            <dd className="text-sm font-medium text-primary">{data.student.email ?? "—"}</dd>
                                        </div>
                                        <div>
                                            <dt className="text-xs text-tertiary">Số điện thoại</dt>
                                            <dd className="tabular text-sm font-medium text-primary">{data.student.phone ?? "—"}</dd>
                                        </div>
                                    </dl>
                                ) : (
                                    <p className="flex items-center gap-2 rounded-lg border border-secondary bg-secondary/40 px-3.5 py-2.5 text-xs text-tertiary">
                                        <Lock01 className="size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                        Email và số điện thoại chỉ hiển thị sau khi ứng viên được chọn vào vòng làm bài.
                                    </p>
                                )}
                            </section>

                            {/* Bản chụp hồ sơ học tập & mục tiêu */}
                            <section className="flex flex-col gap-3 border-t border-secondary pt-4">
                                <h2 className="text-sm font-semibold text-primary">Hồ sơ tại thời điểm ứng tuyển</h2>
                                {data.snapshot.headline && (
                                    <p className="text-sm font-medium text-secondary">{data.snapshot.headline}</p>
                                )}
                                <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                                    <div>
                                        <dt className="text-xs text-tertiary">Trường / Khoa</dt>
                                        <dd className="font-medium text-primary">
                                            {[data.snapshot.schoolName, data.snapshot.facultyName].filter(Boolean).join(" · ") || "—"}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-tertiary">Chuyên ngành</dt>
                                        <dd className="font-medium text-primary">{data.snapshot.majorName ?? "—"}</dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-tertiary">Năm học</dt>
                                        <dd className="tabular font-medium text-primary">
                                            {data.snapshot.yearOfStudy ? `Năm ${data.snapshot.yearOfStudy}` : "—"}
                                        </dd>
                                    </div>
                                    {data.challenge.gpaFilterEnabled && (
                                        <div>
                                            <dt className="text-xs text-tertiary">GPA</dt>
                                            <dd className="tabular font-medium text-primary">
                                                {data.snapshot.gpa !== null ? formatNumber(data.snapshot.gpa, 2) : "—"}
                                            </dd>
                                        </div>
                                    )}
                                    <div>
                                        <dt className="text-xs text-tertiary">Thời gian rảnh / tuần</dt>
                                        <dd className="tabular font-medium text-primary">
                                            {data.snapshot.hoursPerWeek !== null ? `${formatNumber(data.snapshot.hoursPerWeek)} giờ` : "—"}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-tertiary">Địa điểm mong muốn</dt>
                                        <dd className="font-medium text-primary">
                                            {data.snapshot.preferredLocation ?? "—"}
                                            {data.snapshot.openToRemote ? " (sẵn sàng làm từ xa)" : ""}
                                        </dd>
                                    </div>
                                </dl>

                                {(data.snapshot.githubUrl || data.snapshot.linkedinUrl) && (
                                    <div className="flex flex-wrap gap-3 text-sm">
                                        {data.snapshot.githubUrl && (
                                            <a
                                                href={data.snapshot.githubUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 font-medium text-brand-secondary hover:underline"
                                            >
                                                GitHub
                                                <LinkExternal01 className="size-3.5" aria-hidden="true" />
                                            </a>
                                        )}
                                        {data.snapshot.linkedinUrl && (
                                            <a
                                                href={data.snapshot.linkedinUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 font-medium text-brand-secondary hover:underline"
                                            >
                                                LinkedIn
                                                <LinkExternal01 className="size-3.5" aria-hidden="true" />
                                            </a>
                                        )}
                                    </div>
                                )}

                                {data.snapshot.bio && (
                                    <div className="flex flex-col gap-1">
                                        <h3 className="text-xs font-medium text-tertiary">Giới thiệu</h3>
                                        <p className="whitespace-pre-wrap text-sm text-secondary">{data.snapshot.bio}</p>
                                    </div>
                                )}
                                {data.snapshot.goal && (
                                    <div className="flex flex-col gap-1">
                                        <h3 className="text-xs font-medium text-tertiary">Mục tiêu nghề nghiệp</h3>
                                        <p className="whitespace-pre-wrap text-sm text-secondary">{data.snapshot.goal}</p>
                                    </div>
                                )}
                            </section>

                            {/* Thư động lực */}
                            <section className="flex flex-col gap-2 border-t border-secondary pt-4">
                                <h2 className="text-sm font-semibold text-primary">Thư động lực</h2>
                                {data.motivation ? (
                                    <p className="whitespace-pre-wrap text-sm text-secondary">{data.motivation}</p>
                                ) : (
                                    <p className="text-sm text-tertiary">Ứng viên không nhập ghi chú động lực.</p>
                                )}
                            </section>

                            {/* CV đính kèm */}
                            <section className="flex flex-col gap-2 border-t border-secondary pt-4">
                                <h2 className="text-sm font-semibold text-primary">CV đính kèm</h2>
                                {data.cvCopyName && data.cvId ? (
                                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-secondary/50 px-3.5 py-2.5">
                                        <div className="flex min-w-0 items-center gap-2.5">
                                            <File06 className="size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                            <span className="truncate text-sm font-medium text-primary">{data.cvCopyName}</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Button
                                                type="button"
                                                color="secondary"
                                                size="sm"
                                                iconLeading={Eye}
                                                onClick={openCvDrawer}
                                            >
                                                Xem CV tại chỗ
                                            </Button>
                                            <Button
                                                type="button"
                                                color="tertiary"
                                                size="sm"
                                                iconLeading={Download01}
                                                isLoading={downloadingId === data.cvId}
                                                onClick={() => handleSignedDownload("cv", data.cvId!)}
                                            >
                                                Tải xuống
                                            </Button>
                                        </div>
                                    </div>
                                ) : (
                                    <p className="text-sm text-tertiary">Không đính kèm tệp CV.</p>
                                )}
                            </section>

                            {/* Kỹ năng */}
                            <section className="flex flex-col gap-2.5 border-t border-secondary pt-4">
                                <h2 className="text-sm font-semibold text-primary">Kỹ năng</h2>
                                {data.snapshot.skills.length === 0 ? (
                                    <p className="text-sm text-tertiary">Chưa có kỹ năng nào trong bản chụp hồ sơ.</p>
                                ) : (
                                    <ul className="flex flex-wrap gap-2">
                                        {data.snapshot.skills.map((sk) => {
                                            const matchesChallenge = challengeSkillIds.has(sk.skillId);
                                            return (
                                                <li key={sk.skillId || sk.name} className="inline-flex items-center gap-1.5">
                                                    <Badge color={matchesChallenge ? "brand" : "gray"} size="sm">
                                                        {sk.name} · mức {sk.level}/5
                                                    </Badge>
                                                    {sk.evidenceUrl && (
                                                        <a
                                                            href={sk.evidenceUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            aria-label={`Bằng chứng kỹ năng ${sk.name}`}
                                                            className="text-brand-secondary hover:underline"
                                                        >
                                                            <LinkExternal01 className="size-3.5" aria-hidden="true" />
                                                        </a>
                                                    )}
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </section>

                            {/* Dự án, chứng chỉ, kinh nghiệm */}
                            <section className="flex flex-col gap-3 border-t border-secondary pt-4">
                                <h2 className="text-sm font-semibold text-primary">Dự án, chứng chỉ &amp; kinh nghiệm</h2>
                                {data.snapshot.projects.length === 0 ? (
                                    <p className="text-sm text-tertiary">Chưa có dự án hay chứng chỉ nào.</p>
                                ) : (
                                    <ul className="flex flex-col gap-3">
                                        {data.snapshot.projects.map((p) => (
                                            <li key={p.id} className="flex flex-col gap-1.5 rounded-lg border border-secondary p-3.5">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2">
                                                        <Badge color="gray" size="sm">
                                                            {PROJECT_KIND_LABEL[p.kind] ?? p.kind}
                                                        </Badge>
                                                        <span className="text-sm font-semibold text-primary">{p.title}</span>
                                                    </div>
                                                    {p.url && (
                                                        <a
                                                            href={p.url}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1 text-xs font-medium text-brand-secondary hover:underline"
                                                        >
                                                            Xem liên kết
                                                            <LinkExternal01 className="size-3" aria-hidden="true" />
                                                        </a>
                                                    )}
                                                </div>
                                                {p.issuer && <p className="text-xs text-tertiary">Đơn vị cấp: {p.issuer}</p>}
                                                {p.description && (
                                                    <p className="whitespace-pre-wrap text-sm text-secondary">{p.description}</p>
                                                )}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                        </Tabs.Panel>

                        {/* Tab 2: Bài nộp (các phiên bản) */}
                        <Tabs.Panel id="submissions" className="flex flex-col gap-4">
                            {data.submissionsRestrictedMessage ? (
                                <div className="flex items-start gap-3 rounded-xl border border-secondary bg-secondary/40 p-4 text-sm text-secondary">
                                    <Lock01 className="mt-0.5 size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                    <div>
                                        <p className="font-medium text-primary">Bài nộp chưa mở cho doanh nghiệp</p>
                                        <p className="mt-0.5 text-tertiary">{data.submissionsRestrictedMessage}</p>
                                    </div>
                                </div>
                            ) : data.submissions.length === 0 ? (
                                <EmptyState
                                    icon={File06}
                                    title="Chưa có phiên bản bài nộp"
                                    description="Ứng viên chưa nộp sản phẩm nào cho bài toán này."
                                />
                            ) : (
                                <ul className="flex flex-col gap-3">
                                    {[...data.submissions].reverse().map((sub) => (
                                        <li
                                            key={sub.version}
                                            className="flex flex-col gap-3 rounded-xl border border-secondary bg-secondary/30 p-4"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <span className="tabular text-sm font-semibold text-primary">
                                                        Phiên bản v{sub.version}
                                                    </span>
                                                    {sub.isFinal && (
                                                        <Badge color="brand" size="sm">Bản cuối cùng</Badge>
                                                    )}
                                                </div>
                                                <span className="tabular text-xs text-tertiary">
                                                    Nộp lúc {formatDateTime(sub.submittedAt)}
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
                                                            className="flex items-center justify-between gap-2 rounded-lg bg-primary px-3 py-2 text-xs ring-1 ring-secondary"
                                                        >
                                                            <span className="truncate font-medium text-primary">
                                                                {f.fileName} ({formatFileSize(f.size)})
                                                            </span>
                                                            <Button
                                                                type="button"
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

                        {/* Tab 3: Điểm AI */}
                        <Tabs.Panel id="ai">
                            <AiExplainContent
                                challengeId={data.challengeId}
                                studentId={data.studentId}
                                data={data.explain}
                                workScore={data.workScore}
                            />
                        </Tabs.Panel>

                        {/* Tab 4: Lịch sử trạng thái */}
                        <Tabs.Panel id="history">
                            <Timeline items={timelineItems} label="Lịch sử trạng thái đơn ứng tuyển" />
                        </Tabs.Panel>
                    </Tabs>
                </div>

                {/* Cột bên: Tóm tắt điểm & mốc thời gian */}
                <aside className="flex flex-col gap-5">
                    <section className="flex flex-col gap-3 rounded-xl bg-primary p-5 ring-1 ring-secondary">
                        <h2 className="text-sm font-semibold text-primary">Tóm tắt đánh giá</h2>
                        <dl className="flex flex-col gap-2.5 text-sm">
                            <div className="flex items-center justify-between gap-2">
                                <dt className="text-tertiary">% phù hợp (AI gợi ý)</dt>
                                <dd className="tabular font-semibold text-primary">
                                    {!data.aiEnabled ? (
                                        <span className="text-xs font-normal text-tertiary">AI đang tắt</span>
                                    ) : !data.student.aiScoreVisible ? (
                                        <Badge color="gray" size="sm">Không dùng điểm AI</Badge>
                                    ) : data.explain.fitScore !== null ? (
                                        `${formatNumber(data.explain.fitScore)}% (${fitScoreLabel(data.explain.fitScore)})`
                                    ) : (
                                        <span className="text-xs font-normal text-tertiary">Đang tính…</span>
                                    )}
                                </dd>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                                <dt className="text-tertiary">Điểm tiềm năng (AI gợi ý)</dt>
                                <dd className="tabular font-semibold text-primary">
                                    {!data.aiEnabled ? (
                                        <span className="text-xs font-normal text-tertiary">AI đang tắt</span>
                                    ) : !data.student.aiScoreVisible ? (
                                        <span className="text-xs font-normal text-tertiary">—</span>
                                    ) : data.explain.potentialScore !== null ? (
                                        `${formatNumber(data.explain.potentialScore)}/100`
                                    ) : (
                                        <span className="text-xs font-normal text-tertiary">Đang tính…</span>
                                    )}
                                </dd>
                            </div>
                            <div className="flex items-center justify-between gap-2 border-t border-secondary pt-2.5">
                                <dt className="text-tertiary">Điểm bài làm (người chấm)</dt>
                                <dd className="tabular font-semibold text-primary">
                                    {data.workScore !== null ? `${formatNumber(data.workScore, 1)}/10` : "Chưa chấm"}
                                </dd>
                            </div>
                            {data.rank !== null && (
                                <div className="flex items-center justify-between gap-2">
                                    <dt className="text-tertiary">Xếp hạng bài làm</dt>
                                    <dd className="tabular font-semibold text-primary">#{formatNumber(data.rank)}</dd>
                                </div>
                            )}
                        </dl>
                    </section>

                    <section className="flex flex-col gap-3 rounded-xl bg-primary p-5 ring-1 ring-secondary">
                        <h2 className="text-sm font-semibold text-primary">Mốc thời gian đơn</h2>
                        <dl className="flex flex-col gap-2 text-sm">
                            <div className="flex justify-between gap-2">
                                <dt className="text-tertiary">Nộp đơn</dt>
                                <dd className="tabular text-right font-medium text-primary">{formatDateTime(data.appliedAt)}</dd>
                            </div>
                            <div className="flex justify-between gap-2">
                                <dt className="text-tertiary">Vào vòng làm bài</dt>
                                <dd className="tabular text-right font-medium text-primary">{formatDateTime(data.shortlistedAt)}</dd>
                            </div>
                            <div className="flex justify-between gap-2">
                                <dt className="text-tertiary">Nộp bài đầu tiên</dt>
                                <dd className="tabular text-right font-medium text-primary">{formatDateTime(data.submittedAt)}</dd>
                            </div>
                            <div className="flex justify-between gap-2">
                                <dt className="text-tertiary">Quyết định cuối</dt>
                                <dd className="tabular text-right font-medium text-primary">{formatDateTime(data.decidedAt)}</dd>
                            </div>
                            <div className="flex justify-between gap-2 border-t border-secondary pt-2">
                                <dt className="text-tertiary">Suất còn lại</dt>
                                <dd className="tabular font-semibold text-primary">
                                    {formatNumber(data.challenge.slotsLeft)}/{formatNumber(data.challenge.candidateSlots)}
                                </dd>
                            </div>
                        </dl>
                    </section>
                </aside>
            </div>

            <CvViewerDrawer target={cvTarget} onClose={() => setCvTarget(null)} />

            <ConfirmDialog
                isOpen={confirmShortlist}
                onOpenChange={setConfirmShortlist}
                title="Chọn ứng viên vào vòng làm bài"
                description={
                    <p>
                        Bạn xác nhận chọn <strong>{data.student.fullName}</strong> vào vòng làm bài? Hệ thống sẽ trừ 1 suất (còn{" "}
                        <strong className="tabular">{Math.max(0, data.challenge.slotsLeft - 1)}</strong> suất) và hiển thị thông tin liên hệ.
                    </p>
                }
                confirmLabel="Xác nhận chọn"
                onConfirm={handleShortlist}
            />

            <RejectApplicantsModal
                isOpen={rejectOpen}
                onOpenChange={setRejectOpen}
                challengeId={data.challengeId}
                applicationIds={[data.id]}
                applicantLabel={data.student.fullName}
                onSuccess={() => router.refresh()}
            />
        </div>
    );
}
