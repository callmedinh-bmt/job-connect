"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageQuestionSquare, Send01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { FieldError } from "@/components/shared/field-error";
import { useToast } from "@/components/shared/toast";
import { describeError, useApiMutation } from "@/components/shared/use-api";
import { formatDateTime } from "@/lib/datetime";
import type { ChallengeQuestionItem } from "./types";

export interface QuestionBoardProps {
    challengeId: string;
    questions: ChallengeQuestionItem[];
    isAuthenticated: boolean;
}

export function QuestionBoard({ challengeId, questions, isAuthenticated }: QuestionBoardProps) {
    const router = useRouter();
    const toast = useToast();
    const [questionText, setQuestionText] = useState("");
    const [localError, setLocalError] = useState<string | null>(null);
    const askMutation = useApiMutation<{ question: string }, unknown>(
        `/api/v1/challenges/${challengeId}/questions`,
        "POST",
    );

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        const trimmed = questionText.trim();
        if (trimmed.length < 5) {
            setLocalError("Câu hỏi cần tối thiểu 5 ký tự.");
            return;
        }
        setLocalError(null);
        try {
            await askMutation.run({ question: trimmed });
            setQuestionText("");
            toast.success("Đã gửi câu hỏi công khai.");
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
        }
    };

    return (
        <div className="flex flex-col gap-5">
            {questions.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-secondary bg-secondary_subtle px-4 py-8 text-center">
                    <MessageQuestionSquare className="size-6 text-fg-quaternary" aria-hidden="true" />
                    <p className="text-sm font-medium text-primary">Chưa có câu hỏi nào</p>
                    <p className="text-xs text-tertiary">
                        Đặt câu hỏi công khai để doanh nghiệp giải đáp cho tất cả ứng viên cùng theo dõi.
                    </p>
                </div>
            ) : (
                <ul className="flex flex-col gap-3">
                    {questions.map((item) => (
                        <li key={item.id} className="rounded-xl border border-secondary bg-primary p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-tertiary">
                                <span className="font-medium text-primary">{item.askerName}</span>
                                <time dateTime={item.createdAt} className="tabular">
                                    {formatDateTime(item.createdAt)}
                                </time>
                            </div>
                            <p className="mt-2 text-sm leading-relaxed text-primary">{item.question}</p>

                            {item.answer ? (
                                <div className="mt-3 rounded-lg bg-secondary_subtle p-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-tertiary">
                                        <span className="font-semibold text-brand-secondary">Phản hồi từ doanh nghiệp</span>
                                        {item.answeredAt && (
                                            <time dateTime={item.answeredAt} className="tabular">
                                                {formatDateTime(item.answeredAt)}
                                            </time>
                                        )}
                                    </div>
                                    <p className="mt-1.5 text-sm leading-relaxed text-secondary">{item.answer}</p>
                                </div>
                            ) : (
                                <p className="mt-2.5 text-xs text-tertiary">Đang chờ doanh nghiệp phản hồi.</p>
                            )}
                        </li>
                    ))}
                </ul>
            )}

            {isAuthenticated ? (
                <form onSubmit={handleSubmit} className="flex flex-col gap-2.5 rounded-xl border border-secondary bg-secondary_subtle p-4">
                    <label htmlFor="challenge-question-input" className="text-sm font-semibold text-primary">
                        Đặt câu hỏi công khai
                    </label>
                    <textarea
                        id="challenge-question-input"
                        rows={3}
                        maxLength={2000}
                        value={questionText}
                        onChange={(e) => setQuestionText(e.target.value)}
                        placeholder="Hỏi thêm về phạm vi bài toán, dữ liệu mẫu hoặc yêu cầu sản phẩm nộp…"
                        className="w-full rounded-lg border border-primary bg-primary px-3 py-2 text-sm text-primary placeholder:text-placeholder focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none"
                    />
                    <FieldError message={localError ?? askMutation.fieldErrors.question ?? askMutation.error?.message} />
                    <div className="flex items-center justify-between gap-3">
                        <span className="tabular text-xs text-tertiary">{questionText.length}/2000 ký tự</span>
                        <Button type="submit" color="primary" size="sm" iconLeading={Send01} isLoading={askMutation.isLoading}>
                            Gửi câu hỏi
                        </Button>
                    </div>
                </form>
            ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-secondary bg-secondary_subtle px-4 py-3 text-sm">
                    <p className="text-secondary">Đăng nhập để đặt câu hỏi công khai về bài toán này.</p>
                    <Link
                        href={`/login?next=${encodeURIComponent(`/challenges/${challengeId}`)}`}
                        className="font-semibold text-brand-secondary hover:text-brand-secondary_hover"
                    >
                        Đăng nhập →
                    </Link>
                </div>
            )}
        </div>
    );
}
