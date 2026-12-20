"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle, Flag01, HelpCircle, XCircle } from "@untitledui/icons";
import { Dialog, Modal, ModalOverlay } from "@/components/application/slideout-menus/slideout-menu";
import { Button } from "@/components/base/buttons/button";
import { CloseButton } from "@/components/base/buttons/close-button";
import { formatNumber } from "@/lib/datetime";
import type { MatchExplanation } from "@/modules/matching/schema";
import { cx } from "@/utils/cx";

export interface AiScoreProps {
    /** Điểm 0-100. Bỏ trống khi chưa có. */
    score: number | null;
    /** Điểm tiềm năng 0-100 (nếu có). */
    potential?: number | null;
    /** ready: hiện điểm; computing: đang tính, tự làm mới; disabled: người dùng/nhà trường tắt điểm AI. */
    status?: "ready" | "computing" | "disabled";
    /** Nhãn mô tả điểm, ví dụ "Phù hợp". */
    label?: string;
    explanation?: MatchExplanation;
    /** Gọi khi người dùng bấm "Báo điểm chưa đúng". Không truyền thì ẩn nút. */
    onReport?: () => void;
    /** Chu kỳ tự làm mới khi đang tính (ms). */
    refreshMs?: number;
    size?: "sm" | "md";
}

function ScoreRing({ value, size }: { value: number; size: "sm" | "md" }) {
    const px = size === "sm" ? 44 : 64;
    const stroke = size === "sm" ? 5 : 6;
    const r = (px - stroke) / 2;
    const c = 2 * Math.PI * r;
    return (
        <div className="relative shrink-0" style={{ width: px, height: px }}>
            <svg width={px} height={px} viewBox={`0 0 ${px} ${px}`} className="-rotate-90" aria-hidden="true">
                <circle cx={px / 2} cy={px / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-[var(--color-border-secondary)]" />
                <circle cx={px / 2} cy={px / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, Math.max(0, value)) / 100)} className="stroke-[var(--color-brand-600)]" />
            </svg>
            <span className={cx("tabular absolute inset-0 flex items-center justify-center font-semibold text-primary", size === "sm" ? "text-sm" : "text-lg")}>{Math.round(value)}</span>
        </div>
    );
}

export function AiScore({ score, potential, status = "ready", label = "Phù hợp", explanation, onReport, refreshMs = 5000, size = "md" }: AiScoreProps) {
    const router = useRouter();
    const [open, setOpen] = useState(false);

    // Đang tính: làm mới dữ liệu server định kỳ cho tới khi có điểm.
    useEffect(() => {
        if (status !== "computing") return;
        const id = window.setInterval(() => router.refresh(), refreshMs);
        return () => window.clearInterval(id);
    }, [status, refreshMs, router]);

    if (status === "disabled") {
        return <p className="text-sm text-tertiary">Không dùng điểm AI. Bạn có thể bật lại trong Cài đặt.</p>;
    }
    if (status === "computing" || score === null) {
        return (
            <p role="status" aria-live="polite" className="flex items-center gap-2 text-sm text-tertiary">
                <span aria-hidden="true" className="size-3 animate-pulse rounded-full bg-brand-solid motion-reduce:animate-none" />
                Đang tính điểm AI gợi ý…
            </p>
        );
    }

    return (
        <div className="flex items-center gap-3">
            <ScoreRing value={score} size={size} />
            <div className="flex flex-col items-start gap-1">
                <p className="text-sm font-medium text-primary">
                    {label}: <span className="tabular">{formatNumber(score)}%</span>
                    {potential != null && <span className="tabular font-normal text-tertiary"> · Tiềm năng {formatNumber(potential)}</span>}
                </p>
                <p className="text-xs text-tertiary">AI gợi ý, chỉ để tham khảo</p>
                {explanation && (
                    <Button color="link-color" size="sm" iconLeading={HelpCircle} onClick={() => setOpen(true)}>
                        Cách tính
                    </Button>
                )}
            </div>
            {explanation && (
                <ModalOverlay isOpen={open} onOpenChange={setOpen} isDismissable>
                    <Modal>
                        <Dialog aria-label="Cách tính điểm AI gợi ý">
                            <ExplainPanel score={score} explanation={explanation} onClose={() => setOpen(false)} onReport={onReport} />
                        </Dialog>
                    </Modal>
                </ModalOverlay>
            )}
        </div>
    );
}

function ExplainPanel({ score, explanation, onClose, onReport }: { score: number; explanation: MatchExplanation; onClose: () => void; onReport?: () => void }) {
    const { components, matchedSkills, missingSkills, actions, missingData, potential } = explanation;
    return (
        <div className="flex w-full flex-col gap-6 p-5">
            <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                    <h2 className="text-lg font-semibold text-primary">Cách tính điểm</h2>
                    <p className="text-sm text-tertiary">
                        Điểm phù hợp <span className="tabular font-medium text-primary">{formatNumber(score)}%</span> do AI gợi ý, không thay thế đánh giá của con người.
                    </p>
                </div>
                <CloseButton label="Đóng" onPress={onClose} />
            </div>

            <section aria-labelledby="ai-components" className="flex flex-col gap-3">
                <h3 id="ai-components" className="text-sm font-semibold text-primary">Các thành phần</h3>
                <ul className="flex flex-col gap-3">
                    {components.map((c) => (
                        <li key={c.key} className="flex flex-col gap-1">
                            <div className="flex justify-between text-sm">
                                <span className="text-secondary">{c.label} <span className="tabular text-tertiary">(trọng số {formatNumber(c.weight * 100)}%)</span></span>
                                <span className="tabular font-medium text-primary">{c.score === null ? "Chưa đủ dữ liệu" : formatNumber(c.score)}</span>
                            </div>
                            <div role="presentation" className="h-1.5 overflow-hidden rounded-full bg-tertiary">
                                <div className="h-full rounded-full bg-brand-solid" style={{ width: `${Math.min(100, Math.max(0, c.score ?? 0))}%` }} />
                            </div>
                        </li>
                    ))}
                </ul>
            </section>

            {(matchedSkills.length > 0 || missingSkills.length > 0) && (
                <section aria-labelledby="ai-skills" className="flex flex-col gap-2">
                    <h3 id="ai-skills" className="text-sm font-semibold text-primary">Kỹ năng</h3>
                    <ul className="flex flex-col gap-1.5">
                        {matchedSkills.map((s) => (
                            <li key={`m-${s}`} className="flex items-center gap-2 text-sm text-secondary">
                                <CheckCircle className="size-4 text-fg-success-secondary" aria-hidden="true" />
                                {s} <span className="text-tertiary">(đã có)</span>
                            </li>
                        ))}
                        {missingSkills.map((s) => (
                            <li key={`x-${s}`} className="flex items-center gap-2 text-sm text-secondary">
                                <XCircle className="size-4 text-fg-error-secondary" aria-hidden="true" />
                                {s} <span className="text-tertiary">(còn thiếu)</span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {actions.length > 0 && (
                <section aria-labelledby="ai-actions" className="flex flex-col gap-2">
                    <h3 id="ai-actions" className="text-sm font-semibold text-primary">Nên làm gì để tăng điểm</h3>
                    <ol className="list-decimal pl-5 text-sm text-secondary marker:text-tertiary">
                        {actions.slice(0, 3).map((a) => (
                            <li key={a} className="py-0.5">{a}</li>
                        ))}
                    </ol>
                </section>
            )}

            {missingData.length > 0 && (
                <section aria-labelledby="ai-missing" className="flex flex-col gap-2">
                    <h3 id="ai-missing" className="flex items-center gap-1.5 text-sm font-semibold text-primary">
                        <AlertTriangle className="size-4 text-fg-warning-secondary" aria-hidden="true" /> Hồ sơ còn thiếu
                    </h3>
                    <ul className="list-disc pl-5 text-sm text-secondary marker:text-tertiary">
                        {missingData.map((m) => (
                            <li key={m}>{m}</li>
                        ))}
                    </ul>
                </section>
            )}

            {potential && (
                <section aria-labelledby="ai-potential" className="flex flex-col gap-2">
                    <h3 id="ai-potential" className="text-sm font-semibold text-primary">Thành phần tiềm năng</h3>
                    <p className="text-sm text-secondary">
                        Đã dùng: {potential.used.length > 0 ? potential.used.join(", ") : "không có"}.
                        {potential.unused.length > 0 && ` Chưa dùng: ${potential.unused.join(", ")}.`}
                    </p>
                    {potential.previousAvg !== null && (
                        <p className="tabular text-sm text-tertiary">
                            Điểm trung bình {potential.previousCount} bài làm trước: {formatNumber(potential.previousAvg, 1)}.
                        </p>
                    )}
                </section>
            )}

            {onReport && (
                <div className="border-t border-secondary pt-4">
                    <Button color="secondary" size="md" iconLeading={Flag01} onClick={onReport}>
                        Báo điểm chưa đúng
                    </Button>
                </div>
            )}
        </div>
    );
}
