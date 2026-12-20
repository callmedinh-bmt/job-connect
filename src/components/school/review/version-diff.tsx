"use client";

import { Badge } from "@/components/base/badges/badges";
import { formatDateTime, formatNumber, formatVnd } from "@/lib/datetime";
import { IP_LABEL, WORK_MODE_LABEL } from "@/modules/common/labels";
import type { IpOwnership, WorkMode } from "@/modules/common/enums";

export interface DiffSnapshot {
    version: number;
    createdAt: string;
    data: Record<string, unknown>;
}

interface DiffFieldDef {
    key: string;
    label: string;
    format?: (val: unknown) => string;
}

function asText(val: unknown): string {
    if (val === null || val === undefined || val === "") return "—";
    if (typeof val === "string") return val.trim() || "—";
    if (typeof val === "number" || typeof val === "boolean") return String(val);
    return JSON.stringify(val);
}

function formatCriteriaList(val: unknown): string {
    if (!Array.isArray(val) || val.length === 0) return "—";
    return val
        .map((item) => {
            const c = item as { name?: string; weight?: number; category?: string };
            return `${c.name ?? "Tiêu chí"} (${c.weight ?? 0}%${c.category ? ` · ${c.category}` : ""})`;
        })
        .join("\n");
}

const DIFF_FIELDS: DiffFieldDef[] = [
    { key: "title", label: "Tiêu đề" },
    { key: "summary", label: "Tóm tắt" },
    { key: "field", label: "Lĩnh vực" },
    { key: "position", label: "Vị trí" },
    {
        key: "workMode",
        label: "Hình thức làm việc",
        format: (v) => (typeof v === "string" ? (WORK_MODE_LABEL[v as WorkMode] ?? v) : "—"),
    },
    { key: "location", label: "Địa điểm" },
    { key: "context", label: "Bối cảnh" },
    { key: "problem", label: "Mô tả bài toán" },
    { key: "requirements", label: "Yêu cầu thực hiện" },
    { key: "deliverables", label: "Sản phẩm đầu ra" },
    { key: "benefitType", label: "Loại quyền lợi" },
    {
        key: "benefitMin",
        label: "Mức quyền lợi tối thiểu",
        format: (v) => (typeof v === "number" ? formatVnd(v) : "—"),
    },
    {
        key: "benefitMax",
        label: "Mức quyền lợi tối đa",
        format: (v) => (typeof v === "number" ? formatVnd(v) : "—"),
    },
    { key: "benefitsText", label: "Mô tả quyền lợi" },
    {
        key: "ipOwnership",
        label: "Quyền sở hữu trí tuệ",
        format: (v) => (typeof v === "string" ? (IP_LABEL[v as IpOwnership] ?? v) : "—"),
    },
    { key: "ipTermsText", label: "Điều khoản SHTT" },
    {
        key: "estimatedHours",
        label: "Giờ làm ước tính",
        format: (v) => (typeof v === "number" ? `${formatNumber(v)} giờ` : "—"),
    },
    {
        key: "candidateSlots",
        label: "Số suất vào vòng làm bài",
        format: (v) => (typeof v === "number" ? formatNumber(v) : "—"),
    },
    {
        key: "positions",
        label: "Số vị trí tuyển",
        format: (v) => (typeof v === "number" ? formatNumber(v) : "—"),
    },
    {
        key: "applyDeadline",
        label: "Hạn nộp đơn",
        format: (v) => (typeof v === "string" ? formatDateTime(v) : "—"),
    },
    {
        key: "submitDeadline",
        label: "Hạn nộp bài",
        format: (v) => (typeof v === "string" ? formatDateTime(v) : "—"),
    },
    {
        key: "criteria",
        label: "Tiêu chí chấm điểm",
        format: formatCriteriaList,
    },
];

export function VersionDiff({
    previous,
    current,
}: {
    previous: DiffSnapshot;
    current: DiffSnapshot;
}) {
    const changes = DIFF_FIELDS.map((field) => {
        const fmt = field.format ?? asText;
        const beforeText = fmt(previous.data[field.key]);
        const afterText = fmt(current.data[field.key]);
        return {
            key: field.key,
            label: field.label,
            before: beforeText,
            after: afterText,
            changed: beforeText !== afterText,
        };
    }).filter((row) => row.changed);

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary px-4 py-3 text-sm">
                <p className="text-secondary">
                    So sánh <span className="font-semibold text-primary">Phiên bản {previous.version}</span> (
                    <span className="tabular">{formatDateTime(previous.createdAt)}</span>) với{" "}
                    <span className="font-semibold text-primary">Phiên bản {current.version}</span> (
                    <span className="tabular">{formatDateTime(current.createdAt)}</span>)
                </p>
                <Badge color={changes.length > 0 ? "brand" : "gray"} size="sm">
                    <span className="tabular">{formatNumber(changes.length)} mục thay đổi</span>
                </Badge>
            </div>

            {changes.length === 0 ? (
                <p className="rounded-lg border border-secondary bg-primary px-4 py-6 text-center text-sm text-tertiary">
                    Không phát hiện thay đổi nội dung giữa hai phiên bản này.
                </p>
            ) : (
                <div className="flex flex-col divide-y divide-secondary overflow-hidden rounded-xl border border-secondary bg-primary">
                    {changes.map((diff) => (
                        <div key={diff.key} className="flex flex-col gap-3 p-4">
                            <p className="text-sm font-semibold text-primary">{diff.label}</p>
                            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                <div className="flex flex-col gap-1 rounded-lg border border-error_subtle bg-error-primary/40 p-3">
                                    <span className="text-xs font-semibold text-error-primary">
                                        Trước (Phiên bản {previous.version})
                                    </span>
                                    <p className="whitespace-pre-wrap break-words text-sm text-secondary">{diff.before}</p>
                                </div>
                                <div className="flex flex-col gap-1 rounded-lg border border-success_subtle bg-success-primary/40 p-3">
                                    <span className="text-xs font-semibold text-success-primary">
                                        Sau (Phiên bản {current.version})
                                    </span>
                                    <p className="whitespace-pre-wrap break-words text-sm text-primary">{diff.after}</p>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
