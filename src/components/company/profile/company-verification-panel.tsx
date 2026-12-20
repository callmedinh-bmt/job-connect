"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
    AlertCircle,
    CheckCircle,
    Clock,
    File06,
    ShieldTick,
    UploadCloud02,
} from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { TextArea } from "@/components/base/textarea/textarea";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter, FormSection } from "@/components/shared/form-section";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { ApiError, apiFetch, describeError, type FieldErrors } from "@/components/shared/use-api";
import { formatDateTime } from "@/lib/datetime";
import type { CompanyStatus } from "@/modules/common/enums";

export interface CompanyVerificationItem {
    id: string;
    status: CompanyStatus;
    licenseFileName: string | null;
    note: string | null;
    reviewedAt: string | null;
    createdAt: string;
}

interface CompanyVerificationPanelProps {
    companyId: string;
    companyStatus: CompanyStatus;
    verifiedAt: string | null;
    initialTaxCode: string | null;
    initialRepresentative: string | null;
    verifications: CompanyVerificationItem[];
    isOwner: boolean;
}

const MAX_MB = 20;

export function CompanyVerificationPanel({
    companyId,
    companyStatus,
    verifiedAt,
    initialTaxCode,
    initialRepresentative,
    verifications,
    isOwner,
}: CompanyVerificationPanelProps) {
    const router = useRouter();
    const toast = useToast();
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [taxCode, setTaxCode] = useState(initialTaxCode ?? "");
    const [representative, setRepresentative] = useState(initialRepresentative ?? "");
    const [note, setNote] = useState("");
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

    const latestVerification = verifications[0] ?? null;
    const latestRejected = verifications.find((v) => v.status === "REJECTED") ?? null;

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0] ?? null;
        setFormError(null);
        setFieldErrors((prev) => ({ ...prev, file: "" }));
        if (!file) {
            setSelectedFile(null);
            return;
        }
        if (file.size > MAX_MB * 1024 * 1024) {
            setFieldErrors((prev) => ({ ...prev, file: `Tệp vượt quá giới hạn tối đa ${MAX_MB} MB.` }));
            setSelectedFile(null);
            return;
        }
        setSelectedFile(file);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!isOwner || submitting) return;

        const nextErrors: FieldErrors = {};
        if (taxCode.trim().length < 5) {
            nextErrors.taxCode = "Mã số thuế cần ít nhất 5 ký tự.";
        }
        if (representative.trim().length < 2) {
            nextErrors.representative = "Vui lòng nhập họ tên người đại diện pháp luật.";
        }
        if (!selectedFile) {
            nextErrors.file = "Vui lòng chọn tệp giấy phép kinh doanh (PDF, PNG hoặc JPG).";
        }
        if (note.length > 1000) {
            nextErrors.note = "Ghi chú không vượt quá 1.000 ký tự.";
        }

        if (Object.keys(nextErrors).length > 0) {
            setFieldErrors(nextErrors);
            return;
        }

        setSubmitting(true);
        setFormError(null);
        setFieldErrors({});
        try {
            const form = new FormData();
            form.append("kind", "license");
            form.append("parentId", companyId);
            form.append("file", selectedFile!);

            const uploadRes = await fetch("/api/v1/uploads", {
                method: "POST",
                credentials: "same-origin",
                body: form,
            });
            if (!uploadRes.ok) {
                const json = (await uploadRes.json().catch(() => null)) as {
                    error?: { code: string; message: string; fields?: Record<string, string>; requestId?: string };
                } | null;
                throw new ApiError(
                    uploadRes.status,
                    json?.error ?? { code: "UPLOAD_ERROR", message: "Không tải lên được tệp giấy phép." },
                );
            }
            const uploaded = (await uploadRes.json()) as { id: string; fileKey: string; fileName: string };

            await apiFetch("/api/v1/company/verification", {
                method: "POST",
                body: {
                    verificationId: uploaded.id,
                    taxCode: taxCode.trim(),
                    representative: representative.trim(),
                    ...(note.trim() ? { note: note.trim() } : {}),
                },
            });

            setSelectedFile(null);
            setNote("");
            if (fileInputRef.current) fileInputRef.current.value = "";
            toast.success("Đã gửi yêu cầu xác minh doanh nghiệp tới nhà trường.");
            router.refresh();
        } catch (err) {
            if (err instanceof ApiError) {
                setFieldErrors(err.fields);
                setFormError(describeError(err));
            } else {
                setFormError(describeError(err));
            }
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="flex flex-col gap-6">
            {/* Trạng thái xác minh hiện tại */}
            <section
                aria-labelledby="verification-status-heading"
                className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary"
            >
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        <ShieldTick className="size-5 text-fg-brand-primary" aria-hidden="true" />
                        <h2 id="verification-status-heading" className="text-md font-semibold text-primary">
                            Trạng thái xác minh doanh nghiệp
                        </h2>
                    </div>
                    <StatusBadge kind="company" status={companyStatus} size="md" />
                </div>

                {companyStatus === "VERIFIED" && (
                    <div className="flex items-start gap-3 rounded-lg bg-success-primary p-3.5 ring-1 ring-success_subtle">
                        <CheckCircle className="mt-0.5 size-5 shrink-0 text-fg-success-primary" aria-hidden="true" />
                        <div className="flex flex-col gap-0.5 text-sm">
                            <p className="font-semibold text-primary">Doanh nghiệp đã được nhà trường xác minh</p>
                            <p className="text-secondary">
                                Thời điểm xác minh: <span className="tabular">{formatDateTime(verifiedAt)}</span>. Bạn có thể đăng bài toán và tiếp nhận hồ sơ sinh viên.
                            </p>
                        </div>
                    </div>
                )}

                {companyStatus === "REJECTED" && (
                    <div role="alert" className="flex items-start gap-3 rounded-lg bg-error-primary p-3.5 ring-1 ring-error_subtle">
                        <AlertCircle className="mt-0.5 size-5 shrink-0 text-fg-error-primary" aria-hidden="true" />
                        <div className="flex flex-col gap-1 text-sm">
                            <p className="font-semibold text-primary">Hồ sơ xác minh trước đó bị từ chối</p>
                            <p className="text-secondary">
                                Lý do: {latestRejected?.note || "Nhà trường chưa ghi chú lý do cụ thể. Vui lòng kiểm tra lại giấy phép kinh doanh và gửi lại."}
                            </p>
                        </div>
                    </div>
                )}

                {companyStatus === "PENDING" && (
                    <div className="flex items-start gap-3 rounded-lg bg-warning-primary p-3.5 ring-1 ring-warning_subtle">
                        <Clock className="mt-0.5 size-5 shrink-0 text-fg-warning-primary" aria-hidden="true" />
                        <div className="flex flex-col gap-0.5 text-sm">
                            <p className="font-semibold text-primary">
                                {latestVerification ? "Đang chờ nhà trường xét duyệt hồ sơ xác minh" : "Chưa gửi hồ sơ xác minh"}
                            </p>
                            <p className="text-secondary">
                                {latestVerification
                                    ? `Hồ sơ gần nhất được gửi lúc ${formatDateTime(latestVerification.createdAt)}. Bạn có thể bổ sung hồ sơ mới bên dưới nếu cần cập nhật giấy phép.`
                                    : "Vui lòng cung cấp mã số thuế, người đại diện và tải lên bản scan/PDF giấy phép đăng ký kinh doanh."}
                            </p>
                        </div>
                    </div>
                )}

                {companyStatus === "SUSPENDED" && (
                    <div role="alert" className="flex items-start gap-3 rounded-lg bg-error-primary p-3.5 ring-1 ring-error_subtle">
                        <AlertCircle className="mt-0.5 size-5 shrink-0 text-fg-error-primary" aria-hidden="true" />
                        <div className="flex flex-col gap-0.5 text-sm">
                            <p className="font-semibold text-primary">Tài khoản doanh nghiệp đang bị tạm khóa</p>
                            <p className="text-secondary">
                                Vui lòng liên hệ bộ phận hợp tác doanh nghiệp của nhà trường để được hỗ trợ mở lại.
                            </p>
                        </div>
                    </div>
                )}
            </section>

            {/* Form gửi yêu cầu xác minh */}
            <form onSubmit={handleSubmit} className="rounded-xl bg-primary px-5 shadow-xs ring-1 ring-secondary">
                <FormSection
                    title="Gửi hồ sơ xác minh"
                    description="Thông tin pháp lý chỉ hiển thị cho cán bộ nhà trường xét duyệt, không công khai với sinh viên."
                    example="Giấy chứng nhận đăng ký doanh nghiệp (PDF/JPG/PNG, tối đa 20 MB)."
                >
                    {!isOwner && (
                        <p className="rounded-lg bg-secondary px-3.5 py-2.5 text-sm text-secondary">
                            Chỉ tài khoản Chủ sở hữu (OWNER) mới có quyền gửi yêu cầu xác minh doanh nghiệp.
                        </p>
                    )}

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1">
                            <Input
                                label="Mã số thuế"
                                placeholder="0101234567"
                                value={taxCode}
                                onChange={(val) => {
                                    setTaxCode(val);
                                    if (fieldErrors.taxCode) setFieldErrors((prev) => ({ ...prev, taxCode: "" }));
                                }}
                                isRequired
                                isDisabled={!isOwner || submitting}
                                isInvalid={Boolean(fieldErrors.taxCode)}
                            />
                            <FieldError message={fieldErrors.taxCode} />
                        </div>

                        <div className="flex flex-col gap-1">
                            <Input
                                label="Người đại diện pháp luật"
                                placeholder="Nguyễn Văn A"
                                value={representative}
                                onChange={(val) => {
                                    setRepresentative(val);
                                    if (fieldErrors.representative) setFieldErrors((prev) => ({ ...prev, representative: "" }));
                                }}
                                isRequired
                                isDisabled={!isOwner || submitting}
                                isInvalid={Boolean(fieldErrors.representative)}
                            />
                            <FieldError message={fieldErrors.representative} />
                        </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <label htmlFor="license-file-input" className="text-sm font-medium text-secondary">
                            Giấy phép đăng ký kinh doanh <span className="text-brand-tertiary">*</span>
                        </label>
                        <div className="flex flex-col gap-2 rounded-lg border border-dashed border-primary bg-secondary_subtle p-4">
                            <div className="flex flex-wrap items-center gap-3">
                                <UploadCloud02 className="size-5 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                <input
                                    id="license-file-input"
                                    ref={fileInputRef}
                                    type="file"
                                    accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                                    disabled={!isOwner || submitting}
                                    onChange={handleFileChange}
                                    className="block w-full max-w-md text-sm text-secondary file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-secondary file:ring-1 file:ring-primary hover:file:bg-primary_hover disabled:cursor-not-allowed disabled:opacity-50"
                                />
                            </div>
                            <p className="text-xs text-tertiary">
                                Hỗ trợ PDF, PNG, JPG. Dung lượng tối đa {MAX_MB} MB.
                                {selectedFile ? ` Đã chọn: ${selectedFile.name}` : ""}
                            </p>
                        </div>
                        <FieldError message={fieldErrors.file} />
                    </div>

                    <div className="flex flex-col gap-1">
                        <TextArea
                            label="Ghi chú gửi nhà trường (không bắt buộc)"
                            placeholder="Thông tin liên hệ người phụ trách xác minh hoặc ghi chú bổ sung..."
                            rows={3}
                            value={note}
                            onChange={(val) => {
                                setNote(val);
                                if (fieldErrors.note) setFieldErrors((prev) => ({ ...prev, note: "" }));
                            }}
                            isDisabled={!isOwner || submitting}
                            isInvalid={Boolean(fieldErrors.note)}
                        />
                        <div className="flex items-center justify-between gap-2">
                            <FieldError message={fieldErrors.note} />
                            <CharCounter value={note} max={1000} className="ml-auto" />
                        </div>
                    </div>

                    {formError && <FieldError message={formError} />}

                    {isOwner && (
                        <div className="flex justify-end pt-1">
                            <Button type="submit" color="primary" size="md" isLoading={submitting}>
                                Gửi yêu cầu xác minh
                            </Button>
                        </div>
                    )}
                </FormSection>
            </form>

            {/* Lịch sử yêu cầu xác minh */}
            <section
                aria-labelledby="verification-history-heading"
                className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary"
            >
                <div className="flex flex-col gap-0.5">
                    <h2 id="verification-history-heading" className="text-md font-semibold text-primary">
                        Lịch sử gửi xác minh
                    </h2>
                    <p className="text-sm text-tertiary">Hiển thị tối đa 5 lần gửi hồ sơ xác minh gần nhất.</p>
                </div>

                {verifications.length === 0 ? (
                    <EmptyState
                        icon={File06}
                        title="Chưa có lịch sử xác minh"
                        description="Khi bạn tải giấy phép kinh doanh và gửi yêu cầu, tiến trình xét duyệt sẽ được ghi nhận tại đây."
                        className="py-6"
                    />
                ) : (
                    <ul className="divide-y divide-secondary">
                        {verifications.map((item) => (
                            <li key={item.id} className="flex flex-col gap-2 py-3.5 first:pt-0 last:pb-0">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <File06 className="size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                        <span className="truncate text-sm font-medium text-primary">{item.licenseFileName || "Giấy phép kinh doanh"}</span>
                                    </div>
                                    <StatusBadge kind="company" status={item.status} size="sm" />
                                </div>
                                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-tertiary">
                                    <span>Gửi lúc: <span className="tabular text-secondary">{formatDateTime(item.createdAt)}</span></span>
                                    {item.reviewedAt && (
                                        <span>Xét duyệt lúc: <span className="tabular text-secondary">{formatDateTime(item.reviewedAt)}</span></span>
                                    )}
                                </div>
                                {item.note && (
                                    <p
                                        className={
                                            item.status === "REJECTED"
                                                ? "rounded-lg bg-error-primary px-3 py-2 text-sm text-error-primary ring-1 ring-error_subtle"
                                                : "rounded-lg bg-secondary px-3 py-2 text-sm text-secondary"
                                        }
                                    >
                                        {item.status === "REJECTED" ? `Lý do từ chối: ${item.note}` : `Ghi chú: ${item.note}`}
                                    </p>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
}
