"use client";

import { useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle, Flag01, HelpCircle, XCircle } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { AiScore } from "@/components/shared/ai-score";
import { FieldError } from "@/components/shared/field-error";
import { useToast } from "@/components/shared/toast";
import { describeError, useApiMutation } from "@/components/shared/use-api";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import { fitScoreLabel, type SerializedMatchExplain } from "./types";

export interface AiExplainContentProps {
    challengeId: string;
    studentId: string;
    data: SerializedMatchExplain;
    workScore?: number | null;
}

const POTENTIAL_PART_LABEL: Record<string, string> = {
    fit: "Điểm phù hợp (60%)",
    previousResults: "Kết quả các bài toán trước (25%)",
    previous: "Kết quả các bài toán trước (25%)",
    evidence: "Bằng chứng năng lực (15%)",
};

function labelPotentialPart(key: string): string {
    return POTENTIAL_PART_LABEL[key] ?? key;
}

export function AiExplainContent({ challengeId, studentId, data, workScore }: AiExplainContentProps) {
    const toast = useToast();
    const [showFormula, setShowFormula] = useState(false);
    const [showFeedback, setShowFeedback] = useState(false);
    const [feedbackMsg, setFeedbackMsg] = useState("");
    const [localError, setLocalError] = useState<string | null>(null);

    const feedbackMutation = useApiMutation<{ challengeId: string; studentId: string; message: string }, unknown>(
        "/api/v1/matching/feedback",
        "POST",
    );

    const handleSubmitFeedback = async (e: FormEvent) => {
        e.preventDefault();
        const trimmed = feedbackMsg.trim();
        if (trimmed.length < 10) {
            setLocalError("Nội dung phản hồi cần ít nhất 10 ký tự.");
            return;
        }
        setLocalError(null);
        try {
            await feedbackMutation.run({ challengeId, studentId, message: trimmed });
            setFeedbackMsg("");
            setShowFeedback(false);
            toast.success("Đã gửi phản hồi về điểm AI tới nhà trường.");
        } catch (err) {
            toast.error(describeError(err));
        }
    };

    if (data.status === "DISABLED") {
        return (
            <div className="rounded-xl border border-secondary bg-secondary/40 p-5">
                <AiScore score={null} status="disabled" />
                <p className="mt-2 text-xs text-tertiary">
                    Nhà trường hiện đang tắt tính năng gợi ý điểm AI trên toàn hệ thống.
                </p>
            </div>
        );
    }

    if (data.status === "HIDDEN_BY_STUDENT") {
        return (
            <div className="flex flex-col gap-2 rounded-xl border border-secondary bg-secondary/40 p-5">
                <div className="flex items-center gap-2">
                    <Badge color="gray" size="sm">Không dùng điểm AI</Badge>
                </div>
                <p className="text-sm text-secondary">
                    Ứng viên đã chọn tắt hiển thị điểm AI gợi ý cho doanh nghiệp. Vui lòng đánh giá trực tiếp qua hồ sơ, kỹ năng, dự án và CV.
                </p>
            </div>
        );
    }

    if (data.status === "PENDING" || data.fitScore === null || !data.explanation) {
        return (
            <div className="rounded-xl border border-secondary bg-secondary/40 p-5">
                <AiScore score={null} status="computing" />
                <p className="mt-2 text-xs text-tertiary">
                    Hệ thống đang tính điểm gợi ý cho hồ sơ này. Dữ liệu sẽ tự cập nhật khi hoàn tất.
                </p>
            </div>
        );
    }

    const { explanation } = data;
    const pot = explanation.potential;
    const hasPreviousData = Boolean(pot && pot.previousCount > 0 && pot.previousAvg !== null);

    return (
        <div className="flex flex-col gap-5">
            {/* Tổng quan điểm bằng component AiScore dùng chung */}
            <div className="flex flex-col gap-4 rounded-xl border border-secondary bg-primary p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <AiScore
                        score={data.fitScore}
                        potential={data.potentialScore}
                        status="ready"
                        label={data.label ?? fitScoreLabel(data.fitScore)}
                        explanation={explanation}
                        onReport={() => setShowFeedback(true)}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                        <Badge color="brand" size="sm">AI gợi ý</Badge>
                        {data.kind === "SNAPSHOT" && (
                            <Badge color="gray" size="sm">Chốt lúc ứng tuyển</Badge>
                        )}
                    </div>
                </div>

                {/* Tách riêng 3 chỉ số: % phù hợp, điểm tiềm năng, điểm bài làm */}
                <div className="grid grid-cols-1 gap-3 border-t border-secondary pt-3 sm:grid-cols-3">
                    <div className="flex flex-col gap-0.5">
                        <span className="text-xs text-tertiary">% phù hợp (AI gợi ý)</span>
                        <span className="tabular text-lg font-semibold text-primary">
                            {formatNumber(data.fitScore)}%
                        </span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                        <span className="text-xs text-tertiary">Điểm tiềm năng (AI gợi ý)</span>
                        <span className="tabular text-lg font-semibold text-primary">
                            {data.potentialScore !== null ? formatNumber(data.potentialScore) : "—"}
                        </span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                        <span className="text-xs text-tertiary">Điểm bài làm (người chấm)</span>
                        <span className="tabular text-lg font-semibold text-primary">
                            {workScore != null ? `${formatNumber(workScore, 1)}/10` : "Chưa chấm"}
                        </span>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-secondary pt-3">
                    <Button
                        type="button"
                        color="secondary"
                        size="sm"
                        iconLeading={HelpCircle}
                        onClick={() => setShowFormula((v) => !v)}
                    >
                        {showFormula ? "Ẩn cách tính" : "Cách tính"}
                    </Button>
                    <Button
                        type="button"
                        color="secondary"
                        size="sm"
                        iconLeading={Flag01}
                        onClick={() => setShowFeedback((v) => !v)}
                    >
                        Báo điểm chưa đúng
                    </Button>
                </div>

                {showFormula && (
                    <div className="flex flex-col gap-2 rounded-lg border border-secondary bg-secondary/50 p-3.5 text-xs leading-relaxed text-secondary">
                        <p className="font-semibold text-primary">Cách tính điểm AI gợi ý</p>
                        <p>
                            <strong>Điểm phù hợp (0–100):</strong> Kỹ năng bắt buộc (45%), Nội dung hồ sơ &amp; ngữ nghĩa (25%), Kỹ năng ưu tiên (15%), Điều kiện ngành/năm/thời gian/địa điểm (15%). Thành phần bài toán không khai báo sẽ được chia lại trọng số.
                        </p>
                        <p>
                            <strong>Điểm tiềm năng (0–100):</strong> 60% Điểm phù hợp + 25% Kết quả bài toán trước (khi sinh viên đồng ý chia sẻ) + 15% Bằng chứng năng lực. Nếu chưa có dữ liệu bài trước, hệ thống chia lại trọng số và không trừ điểm.
                        </p>
                        <p className="text-tertiary">
                            Không sử dụng họ tên, ảnh, giới tính, ngày sinh, quê quán hay GPA để tính điểm. Điểm AI chỉ để tham khảo, không cộng vào điểm chấm bài và không tự động loại/chọn ứng viên.
                        </p>
                    </div>
                )}

                {showFeedback && (
                    <form onSubmit={handleSubmitFeedback} className="flex flex-col gap-2.5 rounded-lg border border-secondary bg-secondary/40 p-3.5">
                        <label htmlFor={`ai-fb-${studentId}`} className="text-xs font-semibold text-primary">
                            Báo điểm chưa đúng (gửi tới nhà trường)
                        </label>
                        <textarea
                            id={`ai-fb-${studentId}`}
                            rows={3}
                            maxLength={2000}
                            value={feedbackMsg}
                            onChange={(e) => setFeedbackMsg(e.target.value)}
                            placeholder="Mô tả lý do bạn thấy điểm AI chưa phản ánh đúng hồ sơ ứng viên…"
                            className="w-full rounded-lg border border-primary bg-primary px-3 py-2 text-xs text-primary placeholder:text-placeholder focus:border-brand focus:outline-none"
                        />
                        <FieldError message={localError ?? feedbackMutation.fieldErrors.message ?? feedbackMutation.error?.message} />
                        <div className="flex justify-end gap-2">
                            <Button type="button" color="tertiary" size="sm" onClick={() => setShowFeedback(false)}>
                                Hủy
                            </Button>
                            <Button type="submit" color="primary" size="sm" isLoading={feedbackMutation.isLoading}>
                                Gửi phản hồi
                            </Button>
                        </div>
                    </form>
                )}
            </div>

            {/* Chi tiết 4 thành phần điểm phù hợp */}
            <section className="flex flex-col gap-3">
                <h3 className="text-sm font-semibold text-primary">Thành phần điểm phù hợp</h3>
                <ul className="flex flex-col gap-3">
                    {explanation.components.map((comp) => (
                        <li key={comp.key} className="flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-2 text-sm">
                                <span className="text-secondary">
                                    {comp.label}{" "}
                                    <span className="tabular text-tertiary">(trọng số {formatNumber(comp.weight * 100)}%)</span>
                                </span>
                                <span className="tabular font-semibold text-primary">
                                    {comp.score === null ? "Không áp dụng" : `${formatNumber(comp.score)}/100`}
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
            </section>

            {/* Điểm tiềm năng: dùng / không dùng, chỉ số bài & điểm TB, KHÔNG tên DN cũ hay nhận xét cũ */}
            <section className="flex flex-col gap-2.5 border-t border-secondary pt-4">
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-primary">Chi tiết điểm tiềm năng</h3>
                    <span className="text-xs text-tertiary">AI gợi ý</span>
                </div>
                {pot ? (
                    <div className="flex flex-col gap-2 text-sm text-secondary">
                        <div>
                            <span className="font-medium text-primary">Thành phần đã dùng: </span>
                            {pot.used.length > 0 ? pot.used.map(labelPotentialPart).join(", ") : "Chưa có"}
                        </div>
                        {pot.unused.length > 0 && (
                            <div>
                                <span className="font-medium text-primary">Không dùng (đã chia lại trọng số): </span>
                                {pot.unused.map(labelPotentialPart).join(", ")}
                            </div>
                        )}
                        <div className="rounded-lg border border-secondary bg-secondary/40 px-3.5 py-2.5 text-sm">
                            {hasPreviousData ? (
                                <p className="tabular text-secondary">
                                    Kết quả các bài trước:{" "}
                                    <strong className="font-semibold text-primary">
                                        {formatNumber(pot.previousCount)} bài
                                    </strong>
                                    , điểm trung bình{" "}
                                    <strong className="font-semibold text-primary">
                                        {formatNumber(pot.previousAvg, 1)}/10
                                    </strong>{" "}
                                    <span className="text-xs text-tertiary">(ẩn danh doanh nghiệp và nhận xét cũ)</span>
                                </p>
                            ) : (
                                <p className="text-tertiary">Chưa có dữ liệu bài trước (không trừ điểm).</p>
                            )}
                            {pot.evidenceRate !== null && (
                                <p className="tabular mt-1 text-xs text-tertiary">
                                    Tỷ lệ kỹ năng yêu cầu có bằng chứng (dự án/chứng chỉ/link):{" "}
                                    <span className="font-medium text-secondary">{formatNumber(pot.evidenceRate)}%</span>
                                </p>
                            )}
                        </div>
                    </div>
                ) : (
                    <p className="text-sm text-tertiary">Chưa có dữ liệu bài trước.</p>
                )}
            </section>

            {/* Kỹ năng khớp & thiếu */}
            {(explanation.matchedSkills.length > 0 || explanation.missingSkills.length > 0) && (
                <section className="flex flex-col gap-2.5 border-t border-secondary pt-4">
                    <h3 className="text-sm font-semibold text-primary">Đối chiếu kỹ năng</h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <span className="text-xs font-medium text-tertiary">Kỹ năng khớp</span>
                            {explanation.matchedSkills.length === 0 ? (
                                <p className="text-sm text-tertiary">Chưa ghi nhận kỹ năng khớp.</p>
                            ) : (
                                <ul className="flex flex-col gap-1.5">
                                    {explanation.matchedSkills.map((sk) => (
                                        <li key={`m-${sk}`} className="flex items-center gap-2 text-sm text-secondary">
                                            <CheckCircle className="size-4 shrink-0 text-fg-success-secondary" aria-hidden="true" />
                                            <span>{sk}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <span className="text-xs font-medium text-tertiary">Kỹ năng còn thiếu</span>
                            {explanation.missingSkills.length === 0 ? (
                                <p className="text-sm text-fg-success-secondary">Đáp ứng đủ kỹ năng bắt buộc.</p>
                            ) : (
                                <ul className="flex flex-col gap-1.5">
                                    {explanation.missingSkills.map((sk) => (
                                        <li key={`x-${sk}`} className="flex items-center gap-2 text-sm text-secondary">
                                            <XCircle className="size-4 shrink-0 text-fg-error-secondary" aria-hidden="true" />
                                            <span>{sk}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>
                </section>
            )}

            {/* 3 việc nên làm */}
            {explanation.actions.length > 0 && (
                <section className="flex flex-col gap-2 border-t border-secondary pt-4">
                    <h3 className="text-sm font-semibold text-primary">3 việc nên làm (gợi ý cải thiện hồ sơ)</h3>
                    <ol className="list-decimal space-y-1 pl-5 text-sm text-secondary marker:text-tertiary">
                        {explanation.actions.slice(0, 3).map((action) => (
                            <li key={action}>{action}</li>
                        ))}
                    </ol>
                </section>
            )}

            {/* Dữ liệu hồ sơ còn thiếu */}
            {explanation.missingData.length > 0 && (
                <section className="flex flex-col gap-2 border-t border-secondary pt-4">
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-primary">
                        <AlertTriangle className="size-4 text-fg-warning-secondary" aria-hidden="true" />
                        Dữ liệu hồ sơ còn thiếu
                    </h3>
                    <ul className="list-disc pl-5 text-sm text-secondary marker:text-tertiary">
                        {explanation.missingData.map((m) => (
                            <li key={m}>{m}</li>
                        ))}
                    </ul>
                </section>
            )}

            {/* Thông tin phiên bản thuật toán và mô hình */}
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-secondary pt-3 text-xs text-tertiary">
                <span className="tabular">
                    Thuật toán: <strong className="font-medium text-secondary">v{data.algorithmVersion ?? "—"}</strong>
                    {" · "}Mô hình: <strong className="font-medium text-secondary">{data.modelVersion ?? "—"}</strong>
                </span>
                {data.computedAt && (
                    <span className="tabular">Tính lúc: {formatDateTime(data.computedAt)}</span>
                )}
            </footer>
        </div>
    );
}
