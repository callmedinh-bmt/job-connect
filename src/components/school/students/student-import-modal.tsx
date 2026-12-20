"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle, FileCheck02, Upload01, XCircle } from "@untitledui/icons";
import { Dialog, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { Badge, BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { useToast } from "@/components/shared/toast";
import { formatNumber } from "@/lib/datetime";
import type { StudentImportCommitResult, StudentImportPreviewResult, StudentImportRowResult } from "@/modules/school/import";
import { cx } from "@/utils/cx";

const MAX_BYTES = 10 * 1024 * 1024;

type RowFilter = "all" | "invalid" | "valid";

async function uploadExcel<T>(endpoint: string, file: File): Promise<T> {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(endpoint, {
        method: "POST",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
        body: form,
    });
    const json = (await res.json().catch(() => null)) as
        | (T & { error?: { message?: string; requestId?: string } })
        | null;
    if (!res.ok) {
        const msg = json?.error?.message ?? "Không xử lý được tệp Excel. Vui lòng kiểm tra lại định dạng.";
        const reqId = json?.error?.requestId ? ` (mã yêu cầu: ${json.error.requestId})` : "";
        throw new Error(`${msg}${reqId}`);
    }
    return json as T;
}

export interface StudentImportModalProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
}

export function StudentImportModal({ isOpen, onOpenChange }: StudentImportModalProps) {
    const router = useRouter();
    const toast = useToast();
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<StudentImportPreviewResult | null>(null);
    const [commitResult, setCommitResult] = useState<StudentImportCommitResult | null>(null);
    const [rowFilter, setRowFilter] = useState<RowFilter>("all");
    const [isPreviewing, setIsPreviewing] = useState(false);
    const [isCommitting, setIsCommitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const isBusy = isPreviewing || isCommitting;

    const resetState = () => {
        setSelectedFile(null);
        setPreview(null);
        setCommitResult(null);
        setRowFilter("all");
        setError(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    const handleClose = (open: boolean) => {
        if (isBusy) return;
        if (!open) resetState();
        onOpenChange(open);
    };

    const handleFilePicked = async (file: File | null) => {
        setError(null);
        setCommitResult(null);
        setPreview(null);
        if (!file) {
            setSelectedFile(null);
            return;
        }
        if (!file.name.toLowerCase().endsWith(".xlsx")) {
            setError("Chỉ hỗ trợ tệp Excel định dạng .xlsx.");
            setSelectedFile(null);
            return;
        }
        if (file.size === 0 || file.size > MAX_BYTES) {
            setError("Dung lượng tệp phải từ 1 byte đến tối đa 10 MB.");
            setSelectedFile(null);
            return;
        }

        setSelectedFile(file);
        setIsPreviewing(true);
        try {
            const res = await uploadExcel<StudentImportPreviewResult>(
                "/api/v1/school/students/import/preview",
                file,
            );
            setPreview(res);
            setRowFilter(res.invalidCount > 0 ? "invalid" : "all");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể đọc tệp Excel.");
        } finally {
            setIsPreviewing(false);
        }
    };

    const handleCommit = async () => {
        if (!selectedFile || !preview || preview.validCount === 0 || isCommitting) return;
        setIsCommitting(true);
        setError(null);
        try {
            const res = await uploadExcel<StudentImportCommitResult>(
                "/api/v1/school/students/import/commit",
                selectedFile,
            );
            setCommitResult(res);
            toast.success(`Đã nhập thành công ${formatNumber(res.importedCount)} sinh viên.`);
            router.refresh();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Nhập danh sách sinh viên thất bại.");
        } finally {
            setIsCommitting(false);
        }
    };

    const rowsToShow: StudentImportRowResult[] = (commitResult?.rows ?? preview?.rows ?? []).filter((r) => {
        if (rowFilter === "valid") return r.valid;
        if (rowFilter === "invalid") return !r.valid;
        return true;
    });

    return (
        <ModalOverlay isOpen={isOpen} onOpenChange={handleClose} isDismissable={!isBusy}>
            <Modal className="sm:max-w-4xl">
                <Dialog aria-label="Nhập danh sách sinh viên từ Excel">
                    <div className="flex max-h-[85vh] w-full flex-col gap-5 overflow-hidden p-6">
                        <div className="flex flex-col gap-1">
                            <h2 className="text-lg font-semibold text-primary">Nhập danh sách sinh viên từ Excel</h2>
                            <p className="text-sm text-tertiary">
                                Tệp <span className="font-medium text-secondary">.xlsx</span> cần có các cột bắt buộc:{" "}
                                <span className="font-medium text-secondary">MSSV, Họ tên, Email, Khoa, Ngành</span> (tùy chọn: Năm học, SĐT). Hệ thống sẽ kiểm tra từng dòng trước khi nhập.
                            </p>
                        </div>

                        {/* Chọn tệp */}
                        <div className="flex flex-col gap-3 rounded-xl border border-dashed border-secondary bg-secondary/50 p-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex min-w-0 items-center gap-3">
                                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-fg-brand-primary ring-1 ring-secondary">
                                    <FileCheck02 className="size-5" aria-hidden="true" />
                                </span>
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-medium text-primary">
                                        {selectedFile ? selectedFile.name : "Chưa chọn tệp Excel"}
                                    </p>
                                    <p className="text-xs text-tertiary">
                                        {selectedFile
                                            ? `${(selectedFile.size / 1024).toFixed(1)} KB · Tối đa 10 MB`
                                            : "Hỗ trợ định dạng .xlsx, tối đa 10 MB"}
                                    </p>
                                </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                                    className="sr-only"
                                    id="student-import-file"
                                    disabled={isBusy}
                                    onChange={(e) => {
                                        const file = e.target.files?.[0] ?? null;
                                        void handleFilePicked(file);
                                    }}
                                />
                                <Button
                                    color="secondary"
                                    size="sm"
                                    iconLeading={Upload01}
                                    isLoading={isPreviewing}
                                    isDisabled={isBusy}
                                    onClick={() => fileInputRef.current?.click()}
                                >
                                    {selectedFile ? "Chọn tệp khác" : "Chọn tệp .xlsx"}
                                </Button>
                            </div>
                        </div>

                        {error && (
                            <div
                                role="alert"
                                className="flex items-start gap-2.5 rounded-lg border border-error_subtle bg-error-primary/40 p-3 text-sm text-error-primary"
                            >
                                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                                <span>{error}</span>
                            </div>
                        )}

                        {commitResult && (
                            <div
                                role="status"
                                className="flex items-start gap-2.5 rounded-lg border border-success_subtle bg-success-primary/40 p-3 text-sm text-success-primary"
                            >
                                <CheckCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                                <span>
                                    Hoàn tất nhập: <strong className="tabular">{formatNumber(commitResult.importedCount)}</strong> sinh viên đã được tạo & xác minh,{" "}
                                    <strong className="tabular">{formatNumber(commitResult.skippedCount)}</strong> dòng lỗi bị bỏ qua.
                                </span>
                            </div>
                        )}

                        {/* Xem trước kết quả kiểm tra từng dòng */}
                        {preview && (
                            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Badge color="gray" size="md">
                                            <span className="tabular">Tổng: {formatNumber(preview.totalRows)} dòng</span>
                                        </Badge>
                                        <BadgeWithIcon color="success" size="md" iconLeading={CheckCircle}>
                                            <span className="tabular">Hợp lệ: {formatNumber(preview.validCount)}</span>
                                        </BadgeWithIcon>
                                        <BadgeWithIcon color={preview.invalidCount > 0 ? "error" : "gray"} size="md" iconLeading={XCircle}>
                                            <span className="tabular">Lỗi: {formatNumber(preview.invalidCount)}</span>
                                        </BadgeWithIcon>
                                    </div>

                                    <div role="tablist" aria-label="Lọc dòng xem trước" className="flex items-center gap-1.5">
                                        {(
                                            [
                                                { key: "all", label: "Tất cả" },
                                                { key: "invalid", label: `Chỉ dòng lỗi (${preview.invalidCount})` },
                                                { key: "valid", label: `Hợp lệ (${preview.validCount})` },
                                            ] as const
                                        ).map((tab) => (
                                            <button
                                                key={tab.key}
                                                type="button"
                                                role="tab"
                                                aria-selected={rowFilter === tab.key}
                                                onClick={() => setRowFilter(tab.key)}
                                                className={cx(
                                                    "rounded-lg px-2.5 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                                                    rowFilter === tab.key
                                                        ? "bg-brand-primary_alt text-brand-secondary ring-1 ring-brand"
                                                        : "bg-secondary text-secondary hover:bg-secondary_hover",
                                                )}
                                            >
                                                {tab.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-secondary">
                                    <table className="w-full border-collapse text-left text-xs sm:text-sm">
                                        <thead className="sticky top-0 z-10 bg-secondary_subtle">
                                            <tr className="border-b border-secondary text-xs font-semibold text-tertiary">
                                                <th scope="col" className="px-3 py-2.5">Dòng</th>
                                                <th scope="col" className="px-3 py-2.5">MSSV</th>
                                                <th scope="col" className="px-3 py-2.5">Họ tên</th>
                                                <th scope="col" className="px-3 py-2.5">Email</th>
                                                <th scope="col" className="px-3 py-2.5">Khoa / Ngành</th>
                                                <th scope="col" className="px-3 py-2.5">Trạng thái & chi tiết lỗi</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-secondary bg-primary">
                                            {rowsToShow.length === 0 ? (
                                                <tr>
                                                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-tertiary">
                                                        Không có dòng nào thuộc bộ lọc này.
                                                    </td>
                                                </tr>
                                            ) : (
                                                rowsToShow.map((row) => (
                                                    <tr
                                                        key={row.rowNumber}
                                                        className={cx(!row.valid && "bg-error-primary/20")}
                                                    >
                                                        <td className="tabular px-3 py-2.5 font-medium text-tertiary">
                                                            #{row.rowNumber}
                                                        </td>
                                                        <td className="tabular px-3 py-2.5 font-medium text-primary">
                                                            {row.studentCode || "—"}
                                                        </td>
                                                        <td className="px-3 py-2.5 text-primary">{row.name || "—"}</td>
                                                        <td className="px-3 py-2.5 text-secondary">{row.email || "—"}</td>
                                                        <td className="px-3 py-2.5 text-secondary">
                                                            {[row.faculty, row.major].filter(Boolean).join(" / ") || "—"}
                                                        </td>
                                                        <td className="px-3 py-2.5">
                                                            {row.valid ? (
                                                                <BadgeWithIcon color="success" size="sm" iconLeading={CheckCircle}>
                                                                    Hợp lệ
                                                                </BadgeWithIcon>
                                                            ) : (
                                                                <div className="flex flex-col gap-1">
                                                                    <BadgeWithIcon color="error" size="sm" iconLeading={XCircle}>
                                                                        Không hợp lệ
                                                                    </BadgeWithIcon>
                                                                    <ul className="list-disc pl-4 text-xs text-error-primary">
                                                                        {row.errors.map((errMsg, idx) => (
                                                                            <li key={idx}>{errMsg}</li>
                                                                        ))}
                                                                    </ul>
                                                                </div>
                                                            )}
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        <div className="flex flex-col-reverse gap-3 border-t border-secondary pt-4 sm:flex-row sm:items-center sm:justify-between">
                            <p className="text-xs text-tertiary">
                                Chỉ các dòng hợp lệ được nhập vào hệ thống; dòng lỗi sẽ được bỏ qua tự động.
                            </p>
                            <div className="flex flex-col-reverse gap-2 sm:flex-row">
                                <Button color="secondary" size="md" isDisabled={isBusy} onClick={() => handleClose(false)}>
                                    {commitResult ? "Đóng" : "Hủy"}
                                </Button>
                                {!commitResult && (
                                    <Button
                                        color="primary"
                                        size="md"
                                        isLoading={isCommitting}
                                        isDisabled={!preview || preview.validCount === 0 || isPreviewing}
                                        onClick={handleCommit}
                                    >
                                        Xác nhận nhập ({formatNumber(preview?.validCount ?? 0)} sinh viên)
                                    </Button>
                                )}
                            </div>
                        </div>
                    </div>
                </Dialog>
            </Modal>
        </ModalOverlay>
    );
}
