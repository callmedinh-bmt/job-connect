"use client";

import { useRef } from "react";
import { AlertCircle, AlertTriangle, ArrowDown, ArrowUp, CheckCircle, Lock01, Plus, Trash01 } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { TextArea } from "@/components/base/textarea/textarea";
import { FieldError } from "@/components/shared/field-error";
import {
    CRITERIA_TEMPLATES,
    CRITERION_CATEGORY_OPTIONS,
    type CriteriaTemplate,
    type DraftCriterionInput,
} from "./types";

export interface CriteriaEditorProps {
    criteria: DraftCriterionInput[];
    onChange: (next: DraftCriterionInput[]) => void;
    locked?: boolean;
    lockReason?: string | null;
    error?: string | null;
}

export function CriteriaEditor({
    criteria,
    onChange,
    locked = false,
    lockReason,
    error,
}: CriteriaEditorProps) {
    const totalWeight = criteria.reduce((sum, c) => sum + (Number.isFinite(c.weight) ? c.weight : 0), 0);
    const diff = 100 - totalWeight;
    const countValid = criteria.length >= 3 && criteria.length <= 8;
    const allPositiveInt = criteria.every((c) => Number.isInteger(c.weight) && c.weight >= 1 && c.weight <= 100);
    const isWeightValid = countValid && allPositiveInt && totalWeight === 100;

    const seqRef = useRef(1);
    const nextId = (prefix: string) => `${prefix}-${seqRef.current++}`;

    const applyTemplate = (tpl: CriteriaTemplate) => {
        if (locked) return;
        onChange(
            tpl.items.map((item) => ({
                ...item,
                id: nextId("crit-tpl"),
            })),
        );
    };

    const addCriterion = () => {
        if (locked || criteria.length >= 8) return;
        const suggestedWeight = diff > 0 ? Math.min(diff, 25) : 10;
        onChange([
            ...criteria,
            {
                id: nextId("crit"),
                name: "",
                description: "",
                category: "Kỹ thuật",
                weight: suggestedWeight,
            },
        ]);
    };

    const updateCriterion = (index: number, patch: Partial<DraftCriterionInput>) => {
        if (locked) return;
        const next = criteria.map((item, idx) => (idx === index ? { ...item, ...patch } : item));
        onChange(next);
    };

    const removeCriterion = (index: number) => {
        if (locked) return;
        onChange(criteria.filter((_, idx) => idx !== index));
    };

    const moveCriterion = (index: number, direction: -1 | 1) => {
        if (locked) return;
        const target = index + direction;
        if (target < 0 || target >= criteria.length) return;
        const next = [...criteria];
        const tmp = next[index]!;
        next[index] = next[target]!;
        next[target] = tmp;
        onChange(next);
    };

    return (
        <div className="flex flex-col gap-5">
            {locked && (
                <div
                    role="status"
                    className="flex items-start gap-3 rounded-xl border border-secondary bg-secondary_subtle p-4"
                >
                    <Lock01 className="mt-0.5 size-5 shrink-0 text-fg-quaternary" aria-hidden="true" />
                    <div className="flex flex-col gap-0.5 text-sm">
                        <p className="font-semibold text-primary">Tiêu chí chấm điểm đã bị khóa</p>
                        <p className="text-secondary">
                            {lockReason ??
                                "Tiêu chí không thể chỉnh sửa sau khi nhà trường đã duyệt bài toán. Chỉ có thể điều chỉnh khi gửi duyệt lại và chưa có sinh viên nào ứng tuyển."}
                        </p>
                    </div>
                </div>
            )}

            {/* Thanh chỉ báo trọng số thời gian thực */}
            <div className="flex flex-col gap-3 rounded-xl border border-secondary bg-primary p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-primary">
                            Tổng trọng số: <span className="tabular">{totalWeight}%</span> / 100%
                        </span>
                        <Badge size="sm" type="color" color={countValid ? "gray" : "warning"}>
                            {criteria.length} tiêu chí (yêu cầu 3–8)
                        </Badge>
                    </div>

                    <div aria-live="polite" className="flex items-center gap-1.5 text-sm font-medium">
                        {isWeightValid ? (
                            <span className="inline-flex items-center gap-1.5 text-success-primary">
                                <CheckCircle className="size-4" aria-hidden="true" />
                                Tổng trọng số hợp lệ (100%)
                            </span>
                        ) : diff > 0 ? (
                            <span className="inline-flex items-center gap-1.5 text-warning-primary">
                                <AlertTriangle className="size-4" aria-hidden="true" />
                                Còn thiếu {diff}% để đủ 100%
                            </span>
                        ) : diff < 0 ? (
                            <span className="inline-flex items-center gap-1.5 text-error-primary">
                                <AlertCircle className="size-4" aria-hidden="true" />
                                Đang thừa {Math.abs(diff)}% (vượt quá 100%)
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1.5 text-error-primary">
                                <AlertCircle className="size-4" aria-hidden="true" />
                                {!countValid
                                    ? "Số lượng tiêu chí phải từ 3 đến 8"
                                    : "Mỗi trọng số phải là số nguyên từ 1 đến 100"}
                            </span>
                        )}
                    </div>
                </div>

                {/* Thanh tiến độ trọng số */}
                <div className="h-2 w-full overflow-hidden rounded-full bg-tertiary">
                    <div
                        className={`h-full transition-all duration-200 ${
                            totalWeight === 100
                                ? "bg-success-solid"
                                : totalWeight > 100
                                  ? "bg-error-solid"
                                  : "bg-brand-solid"
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, totalWeight))}%` }}
                    />
                </div>
            </div>

            {/* Mẫu tiêu chí dựng sẵn */}
            {!locked && (
                <div className="flex flex-col gap-2">
                    <p className="text-xs font-medium text-tertiary">Chèn nhanh mẫu tiêu chí dựng sẵn (tổng 100%):</p>
                    <div className="flex flex-wrap gap-2">
                        {CRITERIA_TEMPLATES.map((tpl) => (
                            <Button
                                key={tpl.id}
                                type="button"
                                color="secondary"
                                size="sm"
                                onClick={() => applyTemplate(tpl)}
                                aria-label={`Chèn mẫu ${tpl.label}: ${tpl.description}`}
                            >
                                {tpl.label}
                            </Button>
                        ))}
                    </div>
                </div>
            )}

            <FieldError message={error} />

            {/* Danh sách tiêu chí */}
            <div className="flex flex-col gap-4">
                {criteria.map((item, idx) => (
                    <div
                        key={item.id}
                        className="flex flex-col gap-4 rounded-xl border border-secondary bg-primary p-4"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-secondary pb-2.5">
                            <span className="text-sm font-semibold text-primary">Tiêu chí {idx + 1}</span>
                            {!locked && (
                                <div className="flex items-center gap-1">
                                    <Button
                                        type="button"
                                        color="tertiary"
                                        size="sm"
                                        iconLeading={ArrowUp}
                                        aria-label={`Đưa tiêu chí ${idx + 1} lên trên`}
                                        isDisabled={idx === 0}
                                        onClick={() => moveCriterion(idx, -1)}
                                    />
                                    <Button
                                        type="button"
                                        color="tertiary"
                                        size="sm"
                                        iconLeading={ArrowDown}
                                        aria-label={`Đưa tiêu chí ${idx + 1} xuống dưới`}
                                        isDisabled={idx === criteria.length - 1}
                                        onClick={() => moveCriterion(idx, 1)}
                                    />
                                    <Button
                                        type="button"
                                        color="tertiary-destructive"
                                        size="sm"
                                        iconLeading={Trash01}
                                        aria-label={`Xóa tiêu chí ${idx + 1}`}
                                        isDisabled={criteria.length <= 1}
                                        onClick={() => removeCriterion(idx)}
                                    />
                                </div>
                            )}
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                            <div className="sm:col-span-6">
                                <Input
                                    label="Tên tiêu chí"
                                    isRequired
                                    isDisabled={locked}
                                    value={item.name}
                                    onChange={(val) => updateCriterion(idx, { name: val })}
                                    placeholder="Ví dụ: Kiến trúc & Chất lượng mã nguồn"
                                />
                            </div>
                            <div className="sm:col-span-4">
                                <NativeSelect
                                    label="Nhóm tiêu chí"
                                    disabled={locked}
                                    value={item.category}
                                    onChange={(e) => updateCriterion(idx, { category: e.target.value })}
                                    options={CRITERION_CATEGORY_OPTIONS.map((c) => ({ label: c, value: c }))}
                                />
                            </div>
                            <div className="sm:col-span-2">
                                <Input
                                    label="Trọng số (%)"
                                    type="number"
                                    isRequired
                                    isDisabled={locked}
                                    value={Number.isFinite(item.weight) ? String(item.weight) : ""}
                                    onChange={(val) => {
                                        const num = val === "" ? 0 : Math.trunc(Number(val));
                                        updateCriterion(idx, { weight: Number.isNaN(num) ? 0 : num });
                                    }}
                                    placeholder="25"
                                />
                            </div>
                        </div>

                        <TextArea
                            label="Mô tả cách chấm (tùy chọn)"
                            rows={2}
                            isDisabled={locked}
                            value={item.description}
                            onChange={(val) => updateCriterion(idx, { description: val })}
                            placeholder="Mô tả rõ mức điểm cao và mức điểm trung bình cho tiêu chí này..."
                        />
                    </div>
                ))}
            </div>

            {!locked && (
                <div className="flex items-center justify-between gap-3">
                    <Button
                        type="button"
                        color="secondary"
                        size="md"
                        iconLeading={Plus}
                        isDisabled={criteria.length >= 8}
                        onClick={addCriterion}
                    >
                        Thêm tiêu chí ({criteria.length}/8)
                    </Button>
                    {criteria.length >= 8 && (
                        <p className="text-xs text-tertiary">Đã đạt tối đa 8 tiêu chí chấm điểm.</p>
                    )}
                </div>
            )}
        </div>
    );
}
