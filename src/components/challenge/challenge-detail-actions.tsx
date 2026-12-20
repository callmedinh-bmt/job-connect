"use client";

import { useState, type FormEvent } from "react";
import { Bookmark, Flag01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { FieldError } from "@/components/shared/field-error";
import { useToast } from "@/components/shared/toast";
import { describeError, useApiMutation } from "@/components/shared/use-api";
import type { UserRole } from "@/modules/common/enums";

export interface ChallengeDetailActionsProps {
    challengeId: string;
    initialBookmarked: boolean;
    actorRole: UserRole | null;
}

export function ChallengeDetailActions({ challengeId, initialBookmarked, actorRole }: ChallengeDetailActionsProps) {
    const toast = useToast();
    const [bookmarked, setBookmarked] = useState(initialBookmarked);
    const [reportOpen, setReportOpen] = useState(false);
    const [reason, setReason] = useState("");
    const [localError, setLocalError] = useState<string | null>(null);

    const bookmarkMutation = useApiMutation<undefined, { bookmarked: boolean }>(
        `/api/v1/challenges/${challengeId}/bookmark`,
        "POST",
    );
    const reportMutation = useApiMutation<{ challengeId: string; reason: string }, unknown>(
        "/api/v1/school/reports",
        "POST",
    );

    const canBookmark = actorRole !== null;
    const canReport = actorRole === "STUDENT" || actorRole === "COMPANY";

    const handleToggleBookmark = async () => {
        const next = !bookmarked;
        setBookmarked(next);
        try {
            const res = await bookmarkMutation.run();
            if (res && typeof res.bookmarked === "boolean") {
                setBookmarked(res.bookmarked);
                toast.success(res.bookmarked ? "Đã lưu bài toán." : "Đã bỏ lưu bài toán.");
            }
        } catch (err) {
            setBookmarked(!next);
            toast.error(describeError(err));
        }
    };

    const handleSubmitReport = async (e: FormEvent) => {
        e.preventDefault();
        const trimmed = reason.trim();
        if (trimmed.length < 10) {
            setLocalError("Vui lòng mô tả lý do báo vi phạm ít nhất 10 ký tự.");
            return;
        }
        setLocalError(null);
        try {
            await reportMutation.run({ challengeId, reason: trimmed });
            setReason("");
            setReportOpen(false);
            toast.success("Đã gửi báo cáo vi phạm đến nhà trường.");
        } catch (err) {
            toast.error(describeError(err));
        }
    };

    if (!canBookmark && !canReport) return null;

    return (
        <div className="flex flex-col items-end gap-2">
            <div className="flex flex-wrap items-center gap-2">
                {canBookmark && (
                    <Button
                        color={bookmarked ? "primary" : "secondary"}
                        size="sm"
                        iconLeading={Bookmark}
                        isLoading={bookmarkMutation.isLoading}
                        onClick={handleToggleBookmark}
                    >
                        {bookmarked ? "Đã lưu" : "Lưu bài"}
                    </Button>
                )}
                {canReport && (
                    <Button
                        color="tertiary"
                        size="sm"
                        iconLeading={Flag01}
                        onClick={() => setReportOpen((v) => !v)}
                    >
                        Báo vi phạm
                    </Button>
                )}
            </div>

            {reportOpen && (
                <form
                    onSubmit={handleSubmitReport}
                    className="mt-1 flex w-full max-w-md flex-col gap-2.5 rounded-xl border border-secondary bg-secondary_subtle p-4 text-left"
                >
                    <label htmlFor="violation-reason" className="text-xs font-semibold text-primary">
                        Báo cáo vi phạm về bài toán này (gửi đến nhà trường)
                    </label>
                    <textarea
                        id="violation-reason"
                        rows={3}
                        maxLength={2000}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Mô tả nội dung có dấu hiệu vi phạm (đề quá tải, điều khoản bất hợp lý, thông tin sai sự thật)…"
                        className="w-full rounded-lg border border-primary bg-primary px-3 py-2 text-xs text-primary placeholder:text-placeholder focus:border-brand focus:outline-none"
                    />
                    <FieldError message={localError ?? reportMutation.fieldErrors.reason ?? reportMutation.error?.message} />
                    <div className="flex items-center justify-end gap-2">
                        <Button type="button" color="tertiary" size="xs" onClick={() => setReportOpen(false)}>
                            Hủy
                        </Button>
                        <Button type="submit" color="secondary-destructive" size="xs" isLoading={reportMutation.isLoading}>
                            Gửi báo cáo
                        </Button>
                    </div>
                </form>
            )}
        </div>
    );
}
