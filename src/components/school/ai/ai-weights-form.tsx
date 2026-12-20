"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { TextArea } from "@/components/base/textarea/textarea";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter } from "@/components/shared/form-section";
import { useToast } from "@/components/shared/toast";
import { describeError, useApiMutation } from "@/components/shared/use-api";
import { FIT_COMPONENT_LABEL } from "@/modules/common/labels";
import type { MatchWeightsInput } from "@/modules/school/dto";

const KEYS = ["required", "content", "preferred", "conditions"] as const;
const MAX_REASON = 1000;

export function AiWeightsForm({ current, currentVersion }: { current: MatchWeightsInput; currentVersion: number }) {
    const router = useRouter();
    const toast = useToast();
    const [values, setValues] = useState<Record<(typeof KEYS)[number], string>>({
        required: String(current.required),
        content: String(current.content),
        preferred: String(current.preferred),
        conditions: String(current.conditions),
    });
    const [reason, setReason] = useState("");
    const [touched, setTouched] = useState(false);
    const mutation = useApiMutation<{ weights: MatchWeightsInput; reason: string }, { version: number }>("/api/v1/school/ai/versions");

    const parsed = useMemo(() => {
        const nums = KEYS.map((k) => (values[k].trim() === "" ? NaN : Number(values[k])));
        const valid = nums.every((n) => Number.isInteger(n) && n >= 0 && n <= 100);
        return { nums, valid, total: valid ? nums.reduce((a, b) => a + b, 0) : null };
    }, [values]);

    const totalOk = parsed.total === 100;
    const reasonError = mutation.fieldErrors.reason ?? (touched && !reason.trim() ? "Bắt buộc nhập lý do thay đổi" : reason.length > MAX_REASON ? "Lý do quá dài" : null);
    const weightsError = touched && !parsed.valid ? "Mỗi trọng số là số nguyên từ 0 đến 100" : touched && !totalOk ? "Tổng trọng số phải đúng bằng 100" : null;

    const submit = async () => {
        setTouched(true);
        if (!parsed.valid || !totalOk || !reason.trim() || reason.length > MAX_REASON) return;
        const [required, content, preferred, conditions] = parsed.nums;
        try {
            const res = await mutation.run({ weights: { required, content, preferred, conditions }, reason: reason.trim() });
            toast.success(res ? `Đã tạo phiên bản ${res.version} của thuật toán.` : "Đã tạo phiên bản mới của thuật toán.");
            setReason("");
            setTouched(false);
            router.refresh();
        } catch (e) {
            toast.error(describeError(e));
        }
    };

    return (
        <form
            noValidate
            className="flex max-w-2xl flex-col gap-5"
            onSubmit={(e) => {
                e.preventDefault();
                void submit();
            }}
        >
            <p className="text-sm text-tertiary">
                Lưu sẽ tạo <span className="font-semibold text-primary">phiên bản mới</span> (sau phiên bản {currentVersion}) và áp dụng cho các hồ sơ tính điểm từ lúc này. Điểm đã tính trước đó không bị sửa.
            </p>
            <div className="grid grid-cols-2 gap-4">
                {KEYS.map((k) => (
                    <Input
                        key={k}
                        label={FIT_COMPONENT_LABEL[k]}
                        type="number"
                        inputMode="numeric"
                        value={values[k]}
                        onChange={(v) => setValues((cur) => ({ ...cur, [k]: v }))}
                        isInvalid={Boolean(weightsError) || Boolean(mutation.fieldErrors[`weights.${k}`])}
                        hint="Phần trăm, 0 đến 100"
                    />
                ))}
            </div>
            <div className="flex flex-col gap-1">
                <p aria-live="polite" className="flex items-center gap-1.5 text-sm font-medium text-secondary">
                    {totalOk ? <CheckCircle className="size-4 text-fg-success-secondary" aria-hidden="true" /> : <AlertCircle className="size-4 text-fg-warning-secondary" aria-hidden="true" />}
                    <span className="tabular">Tổng: {parsed.total ?? "—"} / 100</span>
                    {!totalOk && parsed.total !== null && <span className="text-tertiary">({parsed.total > 100 ? "dư" : "thiếu"} {Math.abs(100 - parsed.total)})</span>}
                </p>
                <FieldError message={weightsError ?? mutation.fieldErrors.weights} />
            </div>
            <div className="flex flex-col gap-1.5">
                <TextArea
                    label="Lý do thay đổi"
                    isRequired
                    rows={3}
                    value={reason}
                    onChange={setReason}
                    isInvalid={Boolean(reasonError)}
                    placeholder="Ví dụ: Tăng trọng số kỹ năng bắt buộc vì phản hồi cho thấy điểm chưa phản ánh năng lực."
                />
                <div className="flex items-start justify-between gap-3">
                    <FieldError message={reasonError} />
                    <CharCounter value={reason} max={MAX_REASON} className="ml-auto" />
                </div>
            </div>
            <div>
                <Button type="submit" size="md" isLoading={mutation.isLoading}>
                    Tạo phiên bản mới
                </Button>
            </div>
        </form>
    );
}
