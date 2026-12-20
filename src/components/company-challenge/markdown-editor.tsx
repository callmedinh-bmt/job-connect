"use client";

import { useMemo, useState } from "react";
import { Edit03, Eye } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Label } from "@/components/base/input/label";
import { TextAreaBase } from "@/components/base/textarea/textarea";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter } from "@/components/shared/form-section";
import { renderSafeMarkdownPreview } from "./types";

export interface MarkdownEditorProps {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    max: number;
    rows?: number;
    required?: boolean;
    disabled?: boolean;
    placeholder?: string;
    hint?: string;
    error?: string | null;
}

/** Ô soạn thảo văn bản có xem trước markdown/HTML an toàn (sanitize). */
export function MarkdownEditor({
    id,
    label,
    value,
    onChange,
    max,
    rows = 6,
    required = false,
    disabled = false,
    placeholder,
    hint,
    error,
}: MarkdownEditorProps) {
    const [mode, setMode] = useState<"edit" | "preview">("edit");
    const previewHtml = useMemo(() => (mode === "preview" ? renderSafeMarkdownPreview(value) : ""), [mode, value]);
    const errorId = `${id}-error`;

    return (
        <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor={id} isRequired={required} isInvalid={Boolean(error)}>
                    {label}
                </Label>
                <div className="flex items-center gap-1 rounded-lg bg-secondary p-0.5 ring-1 ring-secondary">
                    <Button
                        type="button"
                        size="sm"
                        color={mode === "edit" ? "secondary" : "tertiary"}
                        iconLeading={Edit03}
                        onClick={() => setMode("edit")}
                        className="h-7 px-2.5 text-xs"
                    >
                        Soạn thảo
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        color={mode === "preview" ? "secondary" : "tertiary"}
                        iconLeading={Eye}
                        onClick={() => setMode("preview")}
                        className="h-7 px-2.5 text-xs"
                    >
                        Xem trước
                    </Button>
                </div>
            </div>

            {mode === "edit" ? (
                <TextAreaBase
                    id={id}
                    rows={rows}
                    value={value}
                    disabled={disabled}
                    aria-invalid={Boolean(error) || undefined}
                    aria-describedby={error ? errorId : undefined}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder={placeholder}
                />
            ) : (
                <div className="min-h-36 rounded-lg border border-secondary bg-secondary_subtle p-4">
                    {previewHtml ? (
                        <div
                            className="prose prose-sm max-w-none text-secondary"
                            dangerouslySetInnerHTML={{ __html: previewHtml }}
                        />
                    ) : (
                        <p className="text-sm text-tertiary">Chưa có nội dung để xem trước.</p>
                    )}
                </div>
            )}

            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                    <FieldError id={errorId} message={error} />
                    {hint && <p className="text-xs text-tertiary">{hint}</p>}
                    <p className="text-xs text-quaternary">
                        Hỗ trợ định dạng đơn giản: **in đậm**, *in nghiêng*, `mã`, ## tiêu đề, danh sách gạch đầu dòng (- mục).
                    </p>
                </div>
                <CharCounter value={value} max={max} className="shrink-0" />
            </div>
        </div>
    );
}
