"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, Download01, File06, Star01, Trash01, UploadCloud02 } from "@untitledui/icons";
import { BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError } from "@/components/shared/field-error";
import { useToast } from "@/components/shared/toast";
import { ApiError, apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime } from "@/lib/datetime";
import type { StudentCvItem } from "./profile-types";

const MAX_MB = 20;

function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ProfileCvsPanel({ cvs }: { cvs: StudentCvItem[] }) {
    const router = useRouter();
    const toast = useToast();
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [label, setLabel] = useState("");
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [uploading, setUploading] = useState(false);

    const [busyId, setBusyId] = useState<string | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<StudentCvItem | null>(null);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0] ?? null;
        setUploadError(null);
        if (!file) {
            setSelectedFile(null);
            return;
        }
        if (file.size > MAX_MB * 1024 * 1024) {
            setUploadError(`Tệp vượt quá giới hạn tối đa ${MAX_MB} MB.`);
            setSelectedFile(null);
            return;
        }
        setSelectedFile(file);
        if (!label.trim()) {
            setLabel(file.name.replace(/\.[^.]+$/, "").slice(0, 120));
        }
    };

    const handleUpload = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedFile) {
            setUploadError("Vui lòng chọn tệp CV (PDF hoặc DOCX).");
            return;
        }
        setUploading(true);
        setUploadError(null);
        try {
            const form = new FormData();
            form.append("file", selectedFile);
            if (label.trim()) form.append("label", label.trim());

            const res = await fetch("/api/v1/student/cvs", {
                method: "POST",
                credentials: "same-origin",
                body: form,
            });
            if (!res.ok) {
                const json = (await res.json().catch(() => null)) as { error?: { code: string; message: string; requestId?: string } } | null;
                throw new ApiError(res.status, json?.error ?? { code: "UPLOAD_ERROR", message: "Không tải lên được CV." });
            }

            setSelectedFile(null);
            setLabel("");
            if (fileInputRef.current) fileInputRef.current.value = "";
            toast.success("Đã tải lên phiên bản CV mới.");
            router.refresh();
        } catch (err) {
            setUploadError(describeError(err));
        } finally {
            setUploading(false);
        }
    };

    const handleSetDefault = async (cv: StudentCvItem) => {
        setBusyId(cv.id);
        try {
            await apiFetch(`/api/v1/student/cvs/${cv.id}`, {
                method: "PATCH",
                body: { isDefault: true },
            });
            toast.success(`Đã đặt "${cv.label}" làm CV mặc định.`);
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setBusyId(null);
        }
    };

    const handleDownload = async (cv: StudentCvItem) => {
        setBusyId(cv.id);
        try {
            const signed = await apiFetch<{ url: string; fileName: string }>(
                `/api/v1/files/sign?kind=cv&id=${encodeURIComponent(cv.id)}`,
            );
            window.open(signed.url, "_blank", "noopener,noreferrer");
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setBusyId(null);
        }
    };

    const handleDelete = async () => {
        if (!deleteTarget) return;
        await apiFetch(`/api/v1/student/cvs/${deleteTarget.id}`, { method: "DELETE" });
        toast.success(`Đã xóa CV "${deleteTarget.label}".`);
        router.refresh();
    };

    return (
        <div className="flex flex-col gap-6">
            <form onSubmit={handleUpload} className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                <div className="flex flex-col gap-0.5">
                    <h2 className="text-md font-semibold text-primary">Tải lên phiên bản CV mới</h2>
                    <p className="text-sm text-tertiary">
                        Bạn có thể lưu nhiều phiên bản CV theo từng định hướng (ví dụ Backend, Data, Mobile). Hỗ trợ PDF/DOCX tối đa {MAX_MB} MB.
                    </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                        label="Tên gợi nhớ cho phiên bản CV"
                        value={label}
                        onChange={setLabel}
                        placeholder="Ví dụ: CV Backend Java — 2026"
                    />
                    <div className="flex flex-col gap-1.5">
                        <label htmlFor="cv-file-input" className="text-sm font-medium text-secondary">
                            Chọn tệp CV <span className="text-brand-tertiary">*</span>
                        </label>
                        <input
                            ref={fileInputRef}
                            id="cv-file-input"
                            type="file"
                            accept=".pdf,.doc,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                            onChange={handleFileChange}
                            className="block w-full cursor-pointer rounded-lg bg-primary px-3 py-2 text-sm text-secondary shadow-xs ring-1 ring-primary file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-secondary file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-secondary hover:file:bg-primary_hover focus-visible:ring-2 focus-visible:ring-brand"
                        />
                        {selectedFile && (
                            <p className="text-xs text-tertiary">
                                Đã chọn: {selectedFile.name} ({formatFileSize(selectedFile.size)})
                            </p>
                        )}
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                    <FieldError message={uploadError} />
                    <Button type="submit" color="primary" size="md" iconLeading={UploadCloud02} isLoading={uploading} className="ml-auto">
                        Tải lên CV
                    </Button>
                </div>
            </form>

            <section aria-labelledby="cvs-list-heading" className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                <h2 id="cvs-list-heading" className="text-md font-semibold text-primary">
                    Các phiên bản CV đã lưu ({cvs.length})
                </h2>

                {cvs.length === 0 ? (
                    <EmptyState
                        icon={File06}
                        title="Chưa có CV nào được tải lên"
                        description="Tải lên ít nhất 1 CV để hoàn thiện hồ sơ và chọn nhanh khi ứng tuyển bài toán."
                        className="py-8"
                    />
                ) : (
                    <ul className="divide-y divide-secondary">
                        {cvs.map((cv) => (
                            <li key={cv.id} className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex min-w-0 items-start gap-3">
                                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-fg-quaternary">
                                        <File06 className="size-5" aria-hidden="true" />
                                    </span>
                                    <div className="flex min-w-0 flex-col gap-0.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="truncate text-sm font-semibold text-primary">{cv.label}</span>
                                            {cv.isDefault && (
                                                <BadgeWithIcon color="success" size="sm" iconLeading={CheckCircle}>
                                                    Mặc định
                                                </BadgeWithIcon>
                                            )}
                                        </div>
                                        <p className="truncate text-xs text-tertiary">
                                            {cv.fileName} · <span className="tabular">{formatFileSize(cv.size)}</span> · Tải lên {formatDateTime(cv.createdAt)}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex shrink-0 flex-wrap items-center gap-2">
                                    <Button
                                        color="secondary"
                                        size="xs"
                                        iconLeading={Download01}
                                        isLoading={busyId === cv.id}
                                        onClick={() => handleDownload(cv)}
                                    >
                                        Tải xuống
                                    </Button>
                                    {!cv.isDefault && (
                                        <Button
                                            color="secondary"
                                            size="xs"
                                            iconLeading={Star01}
                                            isLoading={busyId === cv.id}
                                            onClick={() => handleSetDefault(cv)}
                                        >
                                            Đặt mặc định
                                        </Button>
                                    )}
                                    <Button
                                        color="tertiary-destructive"
                                        size="xs"
                                        iconLeading={Trash01}
                                        isDisabled={busyId === cv.id}
                                        onClick={() => setDeleteTarget(cv)}
                                    >
                                        Xóa
                                    </Button>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <ConfirmDialog
                isOpen={deleteTarget !== null}
                onOpenChange={(open) => !open && setDeleteTarget(null)}
                title="Xóa phiên bản CV này?"
                description={
                    <>
                        Tệp <strong className="font-semibold text-primary">{deleteTarget?.label}</strong> sẽ bị xóa khỏi hồ sơ. Các đơn ứng tuyển đã nộp trước đó vẫn giữ bản sao tại thời điểm ứng tuyển.
                    </>
                }
                confirmLabel="Xóa CV"
                destructive
                onConfirm={handleDelete}
            />
        </div>
    );
}
