"use client";

import { useState, type FormEvent } from "react";
import { ArrowUpRight, CheckCircle, Flag01, XCircle } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { AiScore } from "@/components/shared/ai-score";
import { FieldError } from "@/components/shared/field-error";
import { useToast } from "@/components/shared/toast";
import { describeError, useApiMutation } from "@/components/shared/use-api";
import { formatNumber } from "@/lib/datetime";
import { fitScoreLabel, type ChallengeMatchData } from "./types";

export interface FitPanelProps {
    challengeId: string;
    match: ChallengeMatchData | null;
    aiStatus: "ready" | "computing" | "disabled";
}

export function FitPanel({ challengeId, match, aiStatus }: FitPanelProps) {
    const toast = useToast();
    const [showFeedback, setShowFeedback] = useState(false);
    const [message, setMessage] = useState("");
    const [localError, setLocalError] = useState<string | null>(null);

    const feedbackMutation = useApiMutation<{ challengeId: string; message: string }, unknown>(
        "/api/v1/matching/feedback",
        "POST",
    );

    const handleSubmitFeedback = async (e: FormEvent) => {
        e.preventDefault();
        const trimmed = message.trim();
        if (trimmed.length < 10) {
            setLocalError("Nội dung phản hồi cần ít nhất 10 ký tự.");
            return;
        }
        setLocalError(null);
        try {
            await feedbackMutation.run({ challengeId, message: trimmed });
            setMessage("");
            setShowFeedback(false);
            toast.success("Đã gửi phản hồi về điểm AI đến nhà trường.");
        } catch (err) {
            toast.error(describeError(err));
        }
    };

    const effectiveStatus = aiStatus === "disabled" ? "disabled" : match ? "ready" : "computing";

    return (
        <section aria-labelledby="fit-panel-heading" className="flex flex-col gap-4 rounded-xl border border-secondary bg-primary p-5">
            <div className="flex items-center justify-between gap-2">
                <h2 id="fit-panel-heading" className="text-base font-semibold text-primary">
                    Mức phù hợp
                </h2>
                {effectiveStatus === "ready" && (
                    <button
                        type="button"
                        onClick={() => setShowFeedback((v) => !v)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-tertiary transition hover:text-brand-secondary"
                    >
                        <Flag01 className="size-3.5" aria-hidden="true" />
                        Báo điểm chưa đúng
                    </button>
                )}
            </div>

            <AiScore
                size="md"
                score={match?.fitScore ?? null}
                status={effectiveStatus}
                label={match ? fitScoreLabel(match.fitScore) : "Phù hợp"}
                explanation={match?.explanation}
                onReport={() => setShowFeedback(true)}
            />

            {effectiveStatus === "ready" && match && (
                <>
                    {match.explanation.components.length > 0 && (
                        <div className="flex flex-col gap-2.5 border-t border-secondary pt-3.5">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-tertiary">
                                Điểm 4 thành phần
                            </h3>
                            <ul className="flex flex-col gap-2.5">
                                {match.explanation.components.map((comp) => (
                                    <li key={comp.key} className="flex flex-col gap-1">
                                        <div className="flex items-center justify-between gap-2 text-xs">
                                            <span className="text-secondary">
                                                {comp.label}{" "}
                                                <span className="tabular text-tertiary">({formatNumber(comp.weight * 100)}%)</span>
                                            </span>
                                            <span className="tabular font-semibold text-primary">
                                                {comp.score === null ? "Chưa có" : `${formatNumber(comp.score)}/100`}
                                            </span>
                                        </div>
                                        <div role="presentation" className="h-1.5 overflow-hidden rounded-full bg-tertiary">
                                            <div
                                                className="h-full rounded-full bg-brand-solid"
                                                style={{ width: `${Math.min(100, Math.max(0, comp.score ?? 0))}%` }}
                                            />
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {(match.explanation.matchedSkills.length > 0 || match.explanation.missingSkills.length > 0) && (
                        <div className="flex flex-col gap-2 border-t border-secondary pt-3.5">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-tertiary">
                                Đối chiếu kỹ năng
                            </h3>
                            <ul className="flex flex-col gap-1.5 text-xs">
                                {match.explanation.matchedSkills.map((sk) => (
                                    <li key={`match-${sk}`} className="flex items-center gap-2 text-secondary">
                                        <CheckCircle className="size-4 shrink-0 text-fg-success-secondary" aria-hidden="true" />
                                        <span>{sk}</span>
                                    </li>
                                ))}
                                {match.explanation.missingSkills.map((sk) => (
                                    <li key={`miss-${sk}`} className="flex items-center gap-2 text-secondary">
                                        <XCircle className="size-4 shrink-0 text-fg-error-secondary" aria-hidden="true" />
                                        <span>
                                            {sk} <span className="text-tertiary">(còn thiếu)</span>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {match.explanation.actions.length > 0 && (
                        <div className="flex flex-col gap-2 border-t border-secondary pt-3.5">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-tertiary">
                                3 việc nên làm để tăng mức phù hợp
                            </h3>
                            <ol className="list-decimal space-y-1 pl-4 text-xs leading-relaxed text-secondary marker:text-tertiary">
                                {match.explanation.actions.slice(0, 3).map((action) => (
                                    <li key={action}>{action}</li>
                                ))}
                            </ol>
                        </div>
                    )}
                </>
            )}

            {showFeedback && (
                <form onSubmit={handleSubmitFeedback} className="flex flex-col gap-2.5 border-t border-secondary pt-3.5">
                    <label htmlFor="fit-feedback-msg" className="text-xs font-semibold text-primary">
                        Mô tả điểm chưa hợp lý (gửi đến nhà trường)
                    </label>
                    <textarea
                        id="fit-feedback-msg"
                        rows={3}
                        maxLength={2000}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="Ví dụ: Tôi đã có dự án chứng minh kỹ năng React nhưng hệ thống chưa tính…"
                        className="w-full rounded-lg border border-primary bg-primary px-3 py-2 text-xs text-primary placeholder:text-placeholder focus:border-brand focus:outline-none"
                    />
                    <FieldError message={localError ?? feedbackMutation.fieldErrors.message ?? feedbackMutation.error?.message} />
                    <div className="flex items-center justify-end gap-2">
                        <Button type="button" color="tertiary" size="xs" onClick={() => setShowFeedback(false)}>
                            Hủy
                        </Button>
                        <Button type="submit" color="secondary" size="xs" isLoading={feedbackMutation.isLoading}>
                            Gửi phản hồi
                        </Button>
                    </div>
                </form>
            )}

            <div className="border-t border-secondary pt-3">
                <Button href="/student/profile" color="secondary" size="sm" iconTrailing={ArrowUpRight} className="w-full">
                    Cập nhật hồ sơ
                </Button>
            </div>
        </section>
    );
}
