"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle, Circle, Clock } from "@untitledui/icons";
import { BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { NativeSelect } from "@/components/base/select/select-native";
import { TextArea } from "@/components/base/textarea/textarea";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter } from "@/components/shared/form-section";
import { useToast } from "@/components/shared/toast";
import { describeError, useApiMutation } from "@/components/shared/use-api";
import { formatDateTime } from "@/lib/datetime";
import { ROLE_LABEL } from "@/modules/common/labels";

export interface MonitoringReportRow {
    id: string;
    challengeId: string;
    challengeTitle: string;
    companyName: string;
    reporterName: string;
    reporterRole: "STUDENT" | "COMPANY" | "SCHOOL";
    reason: string;
    status: "OPEN" | "RESOLVED" | "DISMISSED";
    resolution: string | null;
    createdAt: string;
}

export const REPORT_FILTER_OPTIONS = [
    { label: "Chờ xử lý", value: "OPEN" },
    { label: "Đã xử lý", value: "RESOLVED" },
    { label: "Đã bác bỏ", value: "DISMISSED" },
];

const STATUS_META = {
    OPEN: { label: "Chờ xử lý", color: "warning" as const, icon: Clock },
    RESOLVED: { label: "Đã xử lý", color: "success" as const, icon: CheckCircle },
    DISMISSED: { label: "Đã bác bỏ", color: "gray" as const, icon: Circle },
};

const MAX_RESOLUTION = 2000;

function ReportItem({ item }: { item: MonitoringReportRow }) {
    const router = useRouter();
    const toast = useToast();
    const [open, setOpen] = useState(false);
    const [decision, setDecision] = useState<"RESOLVED" | "DISMISSED">("RESOLVED");
    const [resolution, setResolution] = useState("");
    const mutation = useApiMutation<{ status: string; resolution: string }>(`/api/v1/school/reports/${item.id}/resolve`);
    const meta = STATUS_META[item.status];

    const submit = async () => {
        if (!resolution.trim()) return;
        try {
            await mutation.run({ status: decision, resolution: resolution.trim() });
            toast.success(decision === "RESOLVED" ? "Đã ghi nhận xử lý vi phạm." : "Đã bác bỏ báo cáo.");
            setOpen(false);
            router.refresh();
        } catch (e) {
            toast.error(describeError(e));
        }
    };

    const fieldError = mutation.fieldErrors.resolution ?? (resolution.length > MAX_RESOLUTION ? "Nội dung quá dài" : null);

    return (
        <li className="flex flex-col gap-3 p-4 md:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                    <Link href={`/school/reviews/${item.challengeId}`} className="text-md font-semibold text-primary hover:text-brand-secondary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">{item.challengeTitle}</Link>
                    <p className="text-sm text-tertiary">
                        {item.companyName} · Báo cáo bởi {item.reporterName} ({ROLE_LABEL[item.reporterRole]}) ·{" "}
                        <span className="tabular">{formatDateTime(item.createdAt)}</span>
                    </p>
                </div>
                <BadgeWithIcon color={meta.color} size="sm" iconLeading={meta.icon}>
                    {meta.label}
                </BadgeWithIcon>
            </div>
            <p className="max-w-3xl text-sm whitespace-pre-line text-secondary">{item.reason}</p>

            {item.status !== "OPEN" && item.resolution && (
                <p className="max-w-3xl border-t border-secondary pt-3 text-sm text-secondary">
                    <span className="font-semibold text-primary">Kết quả xử lý: </span>
                    {item.resolution}
                </p>
            )}

            {item.status === "OPEN" && !open && (
                <div>
                    <Button color="secondary" size="sm" onClick={() => setOpen(true)}>
                        Xử lý báo cáo
                    </Button>
                </div>
            )}

            {item.status === "OPEN" && open && (
                <form
                    className="flex max-w-2xl flex-col gap-4 border-t border-secondary pt-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void submit();
                    }}
                >
                    <NativeSelect
                        label="Quyết định"
                        value={decision}
                        onChange={(e) => setDecision(e.target.value as "RESOLVED" | "DISMISSED")}
                        options={[
                            { label: "Xử lý: báo cáo đúng, đã có biện pháp", value: "RESOLVED" },
                            { label: "Bác bỏ: báo cáo không có cơ sở", value: "DISMISSED" },
                        ]}
                    />
                    <div className="flex flex-col gap-1.5">
                        <TextArea
                            label="Kết quả xử lý"
                            isRequired
                            rows={3}
                            value={resolution}
                            onChange={setResolution}
                            isInvalid={Boolean(fieldError)}
                            placeholder="Ví dụ: Đã liên hệ doanh nghiệp, bài toán được chỉnh lại yêu cầu."
                            hint="Người báo cáo sẽ không thấy nội dung này; nó được lưu vào nhật ký thao tác."
                        />
                        <div className="flex items-start justify-between gap-3">
                            <FieldError message={fieldError} />
                            <CharCounter value={resolution} max={MAX_RESOLUTION} className="ml-auto" />
                        </div>
                    </div>
                    {mutation.error && !mutation.fieldErrors.resolution && (
                        <p role="alert" className="flex items-start gap-1.5 text-sm text-error-primary">
                            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                            {describeError(mutation.error)}
                        </p>
                    )}
                    <div className="flex flex-wrap gap-3">
                        <Button type="submit" size="md" isLoading={mutation.isLoading} isDisabled={!resolution.trim() || resolution.length > MAX_RESOLUTION}>
                            Lưu kết quả
                        </Button>
                        <Button color="tertiary" size="md" isDisabled={mutation.isLoading} onClick={() => setOpen(false)}>
                            Hủy
                        </Button>
                    </div>
                </form>
            )}
        </li>
    );
}

export function ReportsList({ items }: { items: MonitoringReportRow[] }) {
    return (
        <ul aria-label="Báo cáo vi phạm" className="divide-y divide-secondary rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
            {items.map((item) => (
                <ReportItem key={item.id} item={item} />
            ))}
        </ul>
    );
}
