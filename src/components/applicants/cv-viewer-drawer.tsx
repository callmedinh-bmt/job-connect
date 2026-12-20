"use client";

import { useEffect, useState } from "react";
import { Download01, File06, LinkExternal01 } from "@untitledui/icons";
import { SlideoutMenu } from "@/components/application/slideout-menus/slideout-menu";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { ErrorState } from "@/components/shared/error-state";
import { apiFetch, describeError } from "@/components/shared/use-api";
import type { ApplicantItem } from "./types";

export interface CvViewerTarget {
    studentName: string;
    studentCode: string | null;
    cvId: string | null;
    cvCopyName: string | null;
    motivation?: string;
    skills?: { name: string; level: number }[];
}

export interface CvViewerDrawerProps {
    target: CvViewerTarget | null;
    onClose: () => void;
}

export function toCvViewerTarget(app: ApplicantItem): CvViewerTarget {
    return {
        studentName: app.student.fullName,
        studentCode: app.student.studentCode,
        cvId: app.cvId,
        cvCopyName: app.cvCopyName,
        motivation: app.motivation,
        skills: app.snapshot.skills.map((s) => ({ name: s.name, level: s.level })),
    };
}

interface SignedState {
    key: string;
    signed: { url: string; fileName: string } | null;
    error: string | null;
}

export function CvViewerDrawer({ target, onClose }: CvViewerDrawerProps) {
    const [retryTick, setRetryTick] = useState(0);
    const [state, setState] = useState<SignedState>({ key: "", signed: null, error: null });

    const requestKey = target?.cvId ? `${target.cvId}:${retryTick}` : "";

    useEffect(() => {
        if (!target?.cvId || !requestKey) return;
        let cancelled = false;
        const cvId = target.cvId;

        apiFetch<{ url: string; fileName: string }>(
            `/api/v1/files/sign?kind=cv&id=${encodeURIComponent(cvId)}`,
        )
            .then((res) => {
                if (!cancelled) setState({ key: requestKey, signed: res, error: null });
            })
            .catch((err) => {
                if (!cancelled) setState({ key: requestKey, signed: null, error: describeError(err) });
            });

        return () => {
            cancelled = true;
        };
    }, [target?.cvId, requestKey]);

    const loading = Boolean(target?.cvId) && state.key !== requestKey;
    const signed = state.key === requestKey ? state.signed : null;
    const error = state.key === requestKey ? state.error : null;

    const isPdf = (signed?.fileName ?? target?.cvCopyName ?? "").toLowerCase().endsWith(".pdf");

    return (
        <SlideoutMenu
            isOpen={Boolean(target)}
            onOpenChange={(open) => !open && onClose()}
            isDismissable
            className="max-w-3xl"
        >
            <SlideoutMenu.Header onClose={onClose} className="border-b border-secondary pb-4">
                <div className="flex flex-col gap-1 pr-8">
                    <h2 className="text-lg font-semibold text-primary">
                        CV ứng viên: {target?.studentName ?? ""}
                    </h2>
                    <p className="text-sm text-tertiary">
                        {target?.studentCode ? `Mã SV: ${target.studentCode} · ` : ""}
                        {target?.cvCopyName ?? "Chưa đính kèm tệp CV"}
                    </p>
                </div>
            </SlideoutMenu.Header>

            <SlideoutMenu.Content className="py-4">
                {!target?.cvId ? (
                    <div className="flex flex-col gap-4 rounded-xl border border-secondary bg-secondary/40 p-5">
                        <div className="flex items-center gap-2 text-sm font-medium text-primary">
                            <File06 className="size-4 text-fg-quaternary" aria-hidden="true" />
                            Ứng viên không đính kèm tệp CV cho đơn này
                        </div>
                        {target?.motivation && (
                            <div className="flex flex-col gap-1">
                                <h3 className="text-xs font-semibold text-tertiary">Thư động lực</h3>
                                <p className="whitespace-pre-wrap text-sm text-secondary">{target.motivation}</p>
                            </div>
                        )}
                        {target?.skills && target.skills.length > 0 && (
                            <div className="flex flex-col gap-2">
                                <h3 className="text-xs font-semibold text-tertiary">Kỹ năng trong hồ sơ</h3>
                                <div className="flex flex-wrap gap-1.5">
                                    {target.skills.map((s, i) => (
                                        <Badge key={`${s.name}-${i}`} color="gray" size="sm">
                                            {s.name} (mức {s.level}/5)
                                        </Badge>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                ) : loading ? (
                    <div role="status" aria-busy="true" className="flex h-[65vh] flex-col items-center justify-center gap-3 rounded-xl border border-secondary bg-secondary/40">
                        <span className="size-6 animate-spin rounded-full border-2 border-secondary border-t-brand-solid motion-reduce:animate-none" />
                        <p className="text-sm text-tertiary">Đang tạo đường dẫn an toàn để xem CV…</p>
                    </div>
                ) : error ? (
                    <ErrorState
                        title="Không thể tải CV"
                        message={error}
                        onRetry={() => setRetryTick((t) => t + 1)}
                    />
                ) : signed ? (
                    <div className="flex flex-col gap-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-secondary bg-secondary/50 px-3.5 py-2.5">
                            <span className="truncate text-sm font-medium text-primary">{signed.fileName}</span>
                            <div className="flex items-center gap-2">
                                <Button
                                    href={signed.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    color="secondary"
                                    size="sm"
                                    iconTrailing={LinkExternal01}
                                >
                                    Mở tab mới
                                </Button>
                                <a
                                    href={signed.url}
                                    download={signed.fileName}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand-solid px-3 py-2 text-sm font-semibold text-white transition hover:bg-brand-solid_hover"
                                >
                                    <Download01 className="size-4" aria-hidden="true" />
                                    Tải xuống
                                </a>
                            </div>
                        </div>

                        {isPdf ? (
                            <iframe
                                src={signed.url}
                                title={`CV của ${target.studentName}`}
                                className="h-[68vh] w-full rounded-xl border border-secondary bg-primary"
                            />
                        ) : (
                            <div className="flex flex-col items-center gap-3 rounded-xl border border-secondary bg-secondary/40 px-4 py-12 text-center">
                                <File06 className="size-8 text-fg-quaternary" aria-hidden="true" />
                                <p className="text-sm font-medium text-primary">
                                    Định dạng tệp này không hỗ trợ xem trực tiếp trong trình duyệt.
                                </p>
                                <p className="text-xs text-tertiary">
                                    Vui lòng tải xuống hoặc mở ở tab mới để xem nội dung CV.
                                </p>
                            </div>
                        )}
                    </div>
                ) : null}
            </SlideoutMenu.Content>
        </SlideoutMenu>
    );
}
