"use client";

import { useEffect, useState } from "react";
import { CheckVerified02, EyeOff, LinkExternal01, ShieldTick } from "@untitledui/icons";
import { Dialog, Modal, ModalOverlay } from "@/components/application/slideout-menus/slideout-menu";
import { Badge, BadgeWithIcon } from "@/components/base/badges/badges";
import { CloseButton } from "@/components/base/buttons/close-button";
import { ErrorState } from "@/components/shared/error-state";
import { CardSkeleton } from "@/components/shared/skeletons";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDate, formatNumber } from "@/lib/datetime";
import { PROJECT_KIND_LABEL } from "@/modules/common/labels";
import type { CompanyPreviewData } from "./profile-types";

export function ProfilePreviewDrawer({
    isOpen,
    onOpenChange,
}: {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const [reloadTick, setReloadTick] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const [preview, setPreview] = useState<CompanyPreviewData | null>(null);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        apiFetch<CompanyPreviewData>("/api/v1/student/profile?preview=company")
            .then((res) => {
                if (!cancelled) {
                    setPreview(res);
                    setError(null);
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(describeError(err));
                }
            });
        return () => {
            cancelled = true;
        };
    }, [isOpen, reloadTick]);

    const loading = isOpen && preview === null && error === null;

    const handleOpenChange = (nextOpen: boolean) => {
        if (!nextOpen) {
            setPreview(null);
            setError(null);
        }
        onOpenChange(nextOpen);
    };

    const handleRetry = () => {
        setPreview(null);
        setError(null);
        setReloadTick((n) => n + 1);
    };

    return (
        <ModalOverlay isOpen={isOpen} onOpenChange={handleOpenChange} isDismissable>
            <Modal>
                <Dialog aria-label="Xem trước hồ sơ như doanh nghiệp thấy">
                    <div className="flex w-full flex-col gap-5 p-6">
                        <div className="flex items-start justify-between gap-3 border-b border-secondary pb-4">
                            <div className="flex flex-col gap-1">
                                <h2 className="text-lg font-semibold text-primary">Xem trước như doanh nghiệp thấy</h2>
                                <p className="text-sm text-tertiary">
                                    Đây là bản chụp hồ sơ hiển thị với doanh nghiệp khi bạn ứng tuyển.
                                </p>
                            </div>
                            <CloseButton label="Đóng" onPress={() => handleOpenChange(false)} />
                        </div>

                        <div className="flex items-start gap-2.5 rounded-lg bg-secondary p-3 text-xs text-secondary">
                            <EyeOff className="mt-0.5 size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                            <span>
                                Email và số điện thoại cá nhân được ẩn tự động để bảo vệ quyền riêng tư cho đến khi bạn xác nhận lịch phỏng vấn.
                            </span>
                        </div>

                        {loading ? (
                            <div className="flex flex-col gap-4">
                                <CardSkeleton />
                                <CardSkeleton />
                            </div>
                        ) : error ? (
                            <ErrorState message={error} onRetry={handleRetry} />
                        ) : preview ? (
                            <div className="flex flex-col gap-5">
                                <div className="flex flex-col gap-1.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h3 className="text-lg font-semibold text-primary">{preview.fullName}</h3>
                                        {preview.verifiedAt && (
                                            <BadgeWithIcon color="success" size="sm" iconLeading={CheckVerified02}>
                                                Đã xác minh
                                            </BadgeWithIcon>
                                        )}
                                    </div>
                                    {preview.headline && <p className="text-sm font-medium text-secondary">{preview.headline}</p>}
                                    <p className="text-sm text-tertiary">
                                        {[
                                            preview.schoolName,
                                            preview.facultyName,
                                            preview.majorName,
                                            preview.yearOfStudy ? `Năm ${preview.yearOfStudy}` : null,
                                            preview.gpa ? `GPA ${preview.gpa}` : null,
                                        ]
                                            .filter(Boolean)
                                            .join(" · ") || "Chưa cập nhật thông tin học tập"}
                                    </p>
                                </div>

                                <div className="flex flex-wrap gap-2">
                                    <BadgeWithIcon color={preview.aiScoreVisible ? "brand" : "gray"} size="sm" iconLeading={ShieldTick}>
                                        {preview.aiScoreVisible ? "Hiển thị điểm AI cho doanh nghiệp" : "Đang ẩn điểm AI"}
                                    </BadgeWithIcon>
                                    <Badge color={preview.shareResultsEnabled ? "success" : "gray"} size="sm">
                                        {preview.shareResultsEnabled
                                            ? preview.previousResultsSummary && preview.previousResultsSummary.count > 0
                                                ? `Chia sẻ ${preview.previousResultsSummary.count} bài trước (TB ${formatNumber(preview.previousResultsSummary.averageScore ?? 0, 1)})`
                                                : "Bật chia sẻ kết quả trước (chưa có bài)"
                                            : "Không chia sẻ kết quả bài trước"}
                                    </Badge>
                                </div>

                                {preview.bio && (
                                    <section className="flex flex-col gap-1">
                                        <h4 className="text-sm font-semibold text-primary">Giới thiệu</h4>
                                        <p className="whitespace-pre-line text-sm text-secondary">{preview.bio}</p>
                                    </section>
                                )}

                                {preview.goal && (
                                    <section className="flex flex-col gap-1">
                                        <h4 className="text-sm font-semibold text-primary">Mục tiêu</h4>
                                        <p className="whitespace-pre-line text-sm text-secondary">{preview.goal}</p>
                                    </section>
                                )}

                                <section className="flex flex-col gap-2">
                                    <h4 className="text-sm font-semibold text-primary">Kỹ năng ({preview.skills.length})</h4>
                                    {preview.skills.length === 0 ? (
                                        <p className="text-sm text-tertiary">Chưa khai báo kỹ năng.</p>
                                    ) : (
                                        <div className="flex flex-wrap gap-1.5">
                                            {preview.skills.map((s) => (
                                                <Badge key={s.skillId} color={s.evidenceUrl ? "success" : "gray"} size="sm">
                                                    {s.name} · {s.level}/5{s.evidenceUrl ? " (có bằng chứng)" : ""}
                                                </Badge>
                                            ))}
                                        </div>
                                    )}
                                </section>

                                <section className="flex flex-col gap-2">
                                    <h4 className="text-sm font-semibold text-primary">Dự án & Chứng chỉ ({preview.projects.length})</h4>
                                    {preview.projects.length === 0 ? (
                                        <p className="text-sm text-tertiary">Chưa có dự án hoặc chứng chỉ.</p>
                                    ) : (
                                        <ul className="flex flex-col gap-3">
                                            {preview.projects.map((p) => (
                                                <li key={p.id} className="flex flex-col gap-1 border-b border-secondary pb-3 last:border-b-0 last:pb-0">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="text-sm font-medium text-primary">{p.title}</span>
                                                        <Badge color="gray" size="sm">
                                                            {PROJECT_KIND_LABEL[p.kind]}
                                                        </Badge>
                                                    </div>
                                                    {(p.issuer || p.startedAt) && (
                                                        <p className="text-xs text-tertiary">
                                                            {[p.issuer, p.startedAt ? formatDate(p.startedAt) : null].filter(Boolean).join(" · ")}
                                                        </p>
                                                    )}
                                                    {p.description && <p className="text-sm text-secondary">{p.description}</p>}
                                                    {p.url && (
                                                        <a
                                                            href={p.url}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1 text-xs font-medium text-brand-secondary hover:underline"
                                                        >
                                                            {p.url}
                                                            <LinkExternal01 className="size-3" aria-hidden="true" />
                                                        </a>
                                                    )}
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </section>

                                <section className="flex flex-col gap-2">
                                    <h4 className="text-sm font-semibold text-primary">CV đính kèm ({preview.cvs.length})</h4>
                                    {preview.cvs.length === 0 ? (
                                        <p className="text-sm text-tertiary">Chưa có CV nào.</p>
                                    ) : (
                                        <ul className="flex flex-col gap-1 text-sm text-secondary">
                                            {preview.cvs.map((cv) => (
                                                <li key={cv.id}>
                                                    {cv.label} ({cv.fileName}){cv.isDefault ? " — Mặc định" : ""}
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </section>
                            </div>
                        ) : null}
                    </div>
                </Dialog>
            </Modal>
        </ModalOverlay>
    );
}
