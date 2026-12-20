"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Toggle } from "@/components/base/toggle/toggle";
import { FieldError } from "@/components/shared/field-error";
import { useToast } from "@/components/shared/toast";
import { describeError, useApiMutation } from "@/components/shared/use-api";
import { FIT_COMPONENT_LABEL } from "@/modules/common/labels";

type SettingType = "int" | "float" | "bool" | "text" | "readonly";

interface SettingMeta {
    label: string;
    hint: string;
    type: SettingType;
    unit?: string;
}

const META: Record<string, SettingMeta> = {
    "challenge.maxEstimatedHours": { label: "Giới hạn giờ làm tối đa", hint: "Số giờ ước tính tối đa của một bài toán (1 đến 400).", type: "int", unit: "giờ" },
    "results.deadlineDays": { label: "Hạn công bố kết quả", hint: "Số ngày sau hạn nộp bài mà doanh nghiệp phải công bố kết quả (1 đến 90).", type: "int", unit: "ngày" },
    "appeal.windowDays": { label: "Thời hạn phúc tra", hint: "Số ngày sinh viên được gửi phúc tra sau khi công bố kết quả (1 đến 30).", type: "int", unit: "ngày" },
    "retention.days": { label: "Thời gian lưu dữ liệu (RETENTION_DAYS)", hint: "Số ngày giữ dữ liệu trước khi dọn; 0 là dọn ngay. Khi chưa chỉnh, giá trị lấy từ biến môi trường RETENTION_DAYS (0 đến 365).", type: "int", unit: "ngày" },
    "profile.minCompleteness": { label: "Độ hoàn thiện hồ sơ tối thiểu", hint: "Sinh viên cần đạt mức này mới được ứng tuyển (0 đến 100).", type: "int", unit: "%" },
    "match.enabled": { label: "Bật AI gợi ý", hint: "Công tắc toàn hệ thống. Cũng có thể đổi ở trang Giám sát AI.", type: "bool" },
    "match.cosineLow": { label: "Ngưỡng tương đồng thấp", hint: "Từ 0 đến 1, phải nhỏ hơn ngưỡng cao.", type: "float" },
    "match.cosineHigh": { label: "Ngưỡng tương đồng cao", hint: "Từ 0 đến 1, phải lớn hơn ngưỡng thấp.", type: "float" },
    "match.weights": { label: "Trọng số điểm AI", hint: "Chỉ đổi qua tạo phiên bản mới để lưu lý do và giữ lịch sử.", type: "readonly" },
    "match.algorithmVersion": { label: "Phiên bản thuật toán", hint: "Tự tăng khi bạn tạo phiên bản mới ở trang Giám sát AI.", type: "readonly" },
    "terms.version": { label: "Phiên bản điều khoản", hint: "Đổi giá trị này khi điều khoản sử dụng được cập nhật.", type: "text" },
};

function readonlyText(key: string, value: unknown): string {
    if (key === "match.weights" && value && typeof value === "object") {
        const w = value as Record<string, number>;
        return (["required", "content", "preferred", "conditions"] as const).map((k) => `${FIT_COMPONENT_LABEL[k]} ${w[k]}%`).join(" · ");
    }
    return String(value);
}

function SettingRow({ settingKey, value }: { settingKey: string; value: unknown }) {
    const router = useRouter();
    const toast = useToast();
    const meta: SettingMeta = META[settingKey] ?? { label: settingKey, hint: "Cài đặt hệ thống.", type: typeof value === "boolean" ? "bool" : typeof value === "number" ? "float" : "text" };
    const [draft, setDraft] = useState(typeof value === "string" || typeof value === "number" ? String(value) : "");
    const [flag, setFlag] = useState(value === true);
    const [localError, setLocalError] = useState<string | null>(null);
    const mutation = useApiMutation<{ key: string; value: unknown }>("/api/v1/school/settings", "PATCH");

    const save = async (next: unknown) => {
        try {
            await mutation.run({ key: settingKey, value: next });
            toast.success(`Đã lưu “${meta.label}”.`);
            router.refresh();
        } catch (e) {
            toast.error(describeError(e));
        }
    };

    const submitNumber = () => {
        const n = Number(draft);
        if (draft.trim() === "" || !Number.isFinite(n) || (meta.type === "int" && !Number.isInteger(n))) {
            setLocalError(meta.type === "int" ? "Nhập một số nguyên" : "Nhập một số hợp lệ");
            return;
        }
        setLocalError(null);
        void save(n);
    };

    const submitText = () => {
        if (!draft.trim()) {
            setLocalError("Không được để trống");
            return;
        }
        setLocalError(null);
        void save(draft.trim());
    };

    const error = localError ?? mutation.error?.message ?? null;
    const unchanged = meta.type === "bool" ? flag === (value === true) : draft.trim() === String(value);

    return (
        <li className="grid grid-cols-1 gap-3 py-5 first:pt-0 lg:grid-cols-[minmax(0,18rem)_1fr] lg:gap-8">
            <div className="flex flex-col gap-1">
                <h3 className="text-sm font-semibold text-primary">{meta.label}</h3>
                <p className="text-sm text-tertiary">{meta.hint}</p>
            </div>
            <div className="flex min-w-0 flex-col gap-2">
                {meta.type === "readonly" ? (
                    <div className="flex flex-wrap items-center gap-3">
                        <p className="tabular text-sm text-primary">{readonlyText(settingKey, value)}</p>
                        <Button href="/school/ai" color="link-color" size="sm">Mở trang Giám sát AI</Button>
                    </div>
                ) : meta.type === "bool" ? (
                    <div className="flex flex-wrap items-center gap-4">
                        <Toggle label={flag ? "Đang bật" : "Đang tắt"} isSelected={flag} onChange={setFlag} />
                        <Button size="sm" isDisabled={unchanged} isLoading={mutation.isLoading} onClick={() => void save(flag)}>Lưu</Button>
                    </div>
                ) : (
                    <form
                        noValidate
                        className="flex flex-wrap items-start gap-3"
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (meta.type === "text") submitText();
                            else submitNumber();
                        }}
                    >
                        <div className="w-full max-w-60">
                            <Input
                                aria-label={meta.label}
                                type={meta.type === "text" ? "text" : "number"}
                                inputMode={meta.type === "int" ? "numeric" : meta.type === "float" ? "decimal" : undefined}
                                value={draft}
                                onChange={setDraft}
                                isInvalid={Boolean(error)}
                                hint={meta.unit ? `Đơn vị: ${meta.unit}` : undefined}
                            />
                        </div>
                        <Button type="submit" size="md" isDisabled={unchanged} isLoading={mutation.isLoading}>Lưu</Button>
                    </form>
                )}
                <FieldError message={error} />
            </div>
        </li>
    );
}

export function SettingsPanel({ settings }: { settings: Record<string, unknown> }) {
    return (
        <div className="flex flex-col gap-4">
            <p className="max-w-3xl text-sm text-tertiary">
                Mỗi cài đặt lưu riêng và ghi vào <Link href="/school/admin?tab=audit" className="font-semibold text-brand-secondary hover:underline">nhật ký thao tác</Link>.
            </p>
            <ul aria-label="Cài đặt hệ thống" className="divide-y divide-secondary rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                {Object.entries(settings).map(([key, value]) => (
                    <SettingRow key={key} settingKey={key} value={value} />
                ))}
            </ul>
        </div>
    );
}
