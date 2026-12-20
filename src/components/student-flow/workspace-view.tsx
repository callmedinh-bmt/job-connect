"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    AlertTriangle,
    ArrowLeft,
    CheckCircle,
    Download01,
    File06,
    LinkExternal01,
    Lock01,
    RefreshCcw01,
    Trash01,
    UploadCloud01,
} from "@untitledui/icons";
import { Tabs } from "@/components/application/tabs/tabs";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { TextArea } from "@/components/base/textarea/textarea";
import { AttachmentList } from "@/components/challenge/attachment-list";
import type { ChallengeAttachmentItem } from "@/components/challenge/types";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter, FormSection } from "@/components/shared/form-section";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { ApiError, apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime } from "@/lib/datetime";
import type { ApplicationStatus, ChallengeStatus } from "@/modules/common/enums";
import { CountdownBadge } from "./countdown-badge";

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 10;

export interface UploadedSubmissionFile {
    fileKey: string;
    fileName: string;
    mime: string;
    size: number;
    kind: "REPORT" | "SOURCE" | "OTHER";
}

export interface SubmissionVersionItem {
    version: number;
    submittedAt: string;
    isFinal: boolean;
    repoUrl: string | null;
    demoUrl: string | null;
    videoUrl: string | null;
    notes: string;
    files: { id: string; fileName: string; size: number; kind: string }[];
}

export interface WorkspaceData {
    applicationId: string;
    applicationStatus: ApplicationStatus;
    challengeId: string;
    challengeTitle: string;
    challengeStatus: ChallengeStatus;
    companyName: string;
    submitDeadline: string | null;
    serverNowIso: string;
    contextHtml: string;
    problemHtml: string;
    requirementsHtml: string;
    deliverablesHtml: string;
    attachments: ChallengeAttachmentItem[];
    initialVersions: SubmissionVersionItem[];
}

const FILE_KIND_OPTIONS = [
    { value: "REPORT", label: "Báo cáo (PDF, DOCX...)" },
    { value: "SOURCE", label: "Mã nguồn nén (ZIP)" },
    { value: "OTHER", label: "Tệp bổ sung khác" },
];

function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isValidHttpsUrl(raw: string): boolean {
    if (!raw.trim()) return true;
    try {
        const u = new URL(raw.trim());
        return u.protocol === "https:";
    } catch {
        return false;
    }
}

export function WorkspaceView({ data }: { data: WorkspaceData }) {
    const router = useRouter();
    const toast = useToast();
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const draftKey = `jobconnect:workspace:${data.applicationId}`;

    const initiallyExpired = data.submitDeadline
        ? Date.parse(data.submitDeadline) <= Date.parse(data.serverNowIso)
        : false;
    const [expired, setExpired] = useState(initiallyExpired);

    const [versions, setVersions] = useState<SubmissionVersionItem[]>(data.initialVersions);
    const [loadingVersions, setLoadingVersions] = useState(false);

    const [repoUrl, setRepoUrl] = useState("");
    const [demoUrl, setDemoUrl] = useState("");
    const [videoUrl, setVideoUrl] = useState("");
    const [notes, setNotes] = useState("");
    const [files, setFiles] = useState<UploadedSubmissionFile[]>([]);
    const [uploadKind, setUploadKind] = useState<"REPORT" | "SOURCE" | "OTHER">("REPORT");
    const [uploading, setUploading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [downloadingId, setDownloadingId] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    const [formError, setFormError] = useState<string | null>(null);
    const [draftDismissed, setDraftDismissed] = useState(false);

    const savedDraftRaw = useSyncExternalStore(
        () => () => undefined,
        () => window.localStorage.getItem(draftKey),
        () => null,
    );

    const hasSavedDraft = Boolean(savedDraftRaw) && !draftDismissed && !repoUrl && !demoUrl && !videoUrl && !notes && files.length === 0;

    const handleRestoreDraft = () => {
        if (!savedDraftRaw) return;
        try {
            const parsed = JSON.parse(savedDraftRaw) as {
                repoUrl?: string;
                demoUrl?: string;
                videoUrl?: string;
                notes?: string;
                files?: UploadedSubmissionFile[];
            };
            if (parsed.repoUrl) setRepoUrl(parsed.repoUrl);
            if (parsed.demoUrl) setDemoUrl(parsed.demoUrl);
            if (parsed.videoUrl) setVideoUrl(parsed.videoUrl);
            if (parsed.notes) setNotes(parsed.notes);
            if (Array.isArray(parsed.files)) setFiles(parsed.files);
            setDraftDismissed(true);
            toast.info("Đã khôi phục bản nháp bài nộp.");
        } catch {
            window.localStorage.removeItem(draftKey);
            setDraftDismissed(true);
        }
    };

    // Tự lưu nháp khi người dùng nhập liệu
    useEffect(() => {
        if (!repoUrl && !demoUrl && !videoUrl && !notes && files.length === 0) return;
        const payload = JSON.stringify({ repoUrl, demoUrl, videoUrl, notes, files });
        window.localStorage.setItem(draftKey, payload);
    }, [draftKey, repoUrl, demoUrl, videoUrl, notes, files]);

    const lockReason = (() => {
        if (expired) {
            return `Đã quá hạn nộp bài (${formatDateTime(data.submitDeadline)}). Biểu mẫu đã được khóa và bản nộp mới nhất (nếu có) sẽ được dùng để chấm điểm.`;
        }
        if (data.challengeStatus !== "IN_PROGRESS") {
            return "Bài toán hiện không ở giai đoạn làm bài nên không thể nộp thêm phiên bản mới.";
        }
        if (data.applicationStatus !== "SHORTLISTED" && data.applicationStatus !== "SUBMITTED") {
            return "Trạng thái đơn hiện tại không cho phép nộp bài.";
        }
        return null;
    })();

    const isLocked = Boolean(lockReason);

    const handleExpire = useCallback(() => {
        setExpired(true);
    }, []);

    const refreshVersions = useCallback(async () => {
        setLoadingVersions(true);
        try {
            const list = await apiFetch<SubmissionVersionItem[]>(
                `/api/v1/submissions/${data.applicationId}/versions`,
            );
            setVersions(list);
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setLoadingVersions(false);
        }
    }, [data.applicationId, toast]);

    const handleFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
        const picked = e.target.files?.[0];
        e.target.value = "";
        if (!picked || isLocked) return;

        if (files.length >= MAX_FILES) {
            toast.error(`Chỉ được đính kèm tối đa ${MAX_FILES} tệp cho mỗi phiên bản nộp.`);
            return;
        }
        if (picked.size > MAX_FILE_BYTES) {
            toast.error("Tệp vượt quá giới hạn tối đa 20 MB.");
            return;
        }

        setUploading(true);
        setFormError(null);
        try {
            const formData = new FormData();
            formData.set("kind", "submission");
            formData.set("parentId", data.applicationId);
            formData.set("submissionKind", uploadKind);
            formData.set("file", picked);

            const res = await fetch("/api/v1/uploads", {
                method: "POST",
                body: formData,
                credentials: "same-origin",
            });
            const json = (await res.json().catch(() => null)) as
                | { data?: UploadedSubmissionFile; error?: { message?: string } }
                | null;
            if (!res.ok || !json?.data) {
                throw new Error(json?.error?.message ?? "Tải tệp lên thất bại. Vui lòng thử lại.");
            }
            setFiles((cur) => [...cur, json.data!]);
            toast.success(`Đã tải lên "${json.data.fileName}".`);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : describeError(err));
        } finally {
            setUploading(false);
        }
    };

    const handleDownloadSubmissionFile = async (fileId: string) => {
        setDownloadingId(fileId);
        try {
            const res = await apiFetch<{ url: string }>(
                `/api/v1/files/sign?kind=submission&id=${encodeURIComponent(fileId)}`,
            );
            if (res?.url) window.open(res.url, "_blank", "noopener,noreferrer");
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setDownloadingId(null);
        }
    };

    const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (isLocked || submitting) return;

        const nextErrors: Record<string, string> = {};
        if (!isValidHttpsUrl(repoUrl)) nextErrors.repoUrl = "Liên kết mã nguồn phải bắt đầu bằng https://";
        if (!isValidHttpsUrl(demoUrl)) nextErrors.demoUrl = "Liên kết demo phải bắt đầu bằng https://";
        if (!isValidHttpsUrl(videoUrl)) nextErrors.videoUrl = "Liên kết video phải bắt đầu bằng https://";
        if (notes.length > 5000) nextErrors.notes = "Ghi chú không được vượt quá 5000 ký tự";

        const hasArtifact = Boolean(repoUrl.trim() || demoUrl.trim() || videoUrl.trim() || files.length > 0);
        if (!hasArtifact) {
            setFormError("Vui lòng cung cấp ít nhất một sản phẩm (liên kết Git/demo/video hoặc tải tệp báo cáo).");
        } else {
            setFormError(null);
        }

        if (Object.keys(nextErrors).length > 0 || !hasArtifact) {
            setFieldErrors(nextErrors);
            return;
        }

        setFieldErrors({});
        setSubmitting(true);
        try {
            const created = await apiFetch<{ version: number }>(`/api/v1/submissions/${data.applicationId}`, {
                method: "POST",
                body: {
                    repoUrl: repoUrl.trim() || null,
                    demoUrl: demoUrl.trim() || null,
                    videoUrl: videoUrl.trim() || null,
                    notes: notes.trim(),
                    files,
                },
            });
            window.localStorage.removeItem(draftKey);
            setDraftDismissed(true);
            toast.success(`Đã nộp thành công phiên bản v${created.version}.`);
            await refreshVersions();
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
            <div>
                <Link
                    href={`/student/applications/${data.applicationId}`}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-tertiary transition hover:text-primary"
                >
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    Quay lại chi tiết đơn
                </Link>
            </div>

            <PageHeader
                title={`Không gian làm bài: ${data.challengeTitle}`}
                description={`${data.companyName} · Hạn nộp ${formatDateTime(data.submitDeadline)}`}
                badge={<StatusBadge kind="application" status={data.applicationStatus} />}
                actions={
                    <CountdownBadge
                        deadlineIso={data.submitDeadline}
                        serverNowIso={data.serverNowIso}
                        prefix="Thời gian còn lại"
                        precise
                        onExpire={handleExpire}
                    />
                }
            />

            {lockReason && (
                <div
                    role="alert"
                    className="flex items-start gap-3 rounded-xl border border-error_subtle bg-error-primary/40 p-4 text-sm text-error-primary"
                >
                    <Lock01 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                    <div className="flex flex-col gap-0.5">
                        <p className="font-semibold">Biểu mẫu nộp bài đã khóa</p>
                        <p>{lockReason}</p>
                    </div>
                </div>
            )}

            <Tabs defaultSelectedKey="submit">
                <Tabs.List type="underline" size="sm" className="mb-6">
                    <Tabs.Item id="submit" label="Nộp bài & Lịch sử" badge={versions.length || undefined} />
                    <Tabs.Item id="brief" label="Đề bài & Tài liệu" badge={data.attachments.length || undefined} />
                </Tabs.List>

                <Tabs.Panel id="submit" className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_24rem]">
                    {/* Form nộp bài */}
                    <form
                        onSubmit={handleSubmit}
                        noValidate
                        className="rounded-xl bg-primary px-5 py-2 ring-1 ring-secondary"
                    >
                        {hasSavedDraft && !isLocked && (
                            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-secondary px-3.5 py-2.5 text-xs text-secondary">
                                <span>Phát hiện bản nháp bài nộp đã lưu trên trình duyệt này.</span>
                                <div className="flex items-center gap-2">
                                    <Button color="secondary" size="sm" onClick={handleRestoreDraft}>
                                        Khôi phục nháp
                                    </Button>
                                    <Button
                                        color="tertiary"
                                        size="sm"
                                        onClick={() => {
                                            window.localStorage.removeItem(draftKey);
                                            setDraftDismissed(true);
                                        }}
                                    >
                                        Xóa nháp
                                    </Button>
                                </div>
                            </div>
                        )}

                        {data.deliverablesHtml && (
                            <div className="mt-4 rounded-lg bg-secondary/70 p-4 ring-1 ring-secondary">
                                <h2 className="mb-2 text-sm font-semibold text-primary">Sản phẩm cần nộp theo bài toán</h2>
                                <div
                                    className="prose prose-sm max-w-none text-secondary"
                                    dangerouslySetInnerHTML={{ __html: data.deliverablesHtml }}
                                />
                            </div>
                        )}

                        <FormSection
                            title="Liên kết sản phẩm"
                            description="Cung cấp các đường dẫn công khai hoặc có quyền xem. Chỉ chấp nhận giao thức https://."
                            example="https://github.com/ten-ban/du-an"
                        >
                            <div className="flex flex-col gap-1.5">
                                <Input
                                    label="Liên kết mã nguồn (Git)"
                                    type="url"
                                    placeholder="https://github.com/..."
                                    value={repoUrl}
                                    onChange={setRepoUrl}
                                    isDisabled={isLocked}
                                    isInvalid={Boolean(fieldErrors.repoUrl)}
                                />
                                <FieldError message={fieldErrors.repoUrl} />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Input
                                    label="Liên kết bản chạy thử (Demo)"
                                    type="url"
                                    placeholder="https://demo.example.com"
                                    value={demoUrl}
                                    onChange={setDemoUrl}
                                    isDisabled={isLocked}
                                    isInvalid={Boolean(fieldErrors.demoUrl)}
                                />
                                <FieldError message={fieldErrors.demoUrl} />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Input
                                    label="Liên kết video trình bày"
                                    type="url"
                                    placeholder="https://youtu.be/..."
                                    value={videoUrl}
                                    onChange={setVideoUrl}
                                    isDisabled={isLocked}
                                    isInvalid={Boolean(fieldErrors.videoUrl)}
                                />
                                <FieldError message={fieldErrors.videoUrl} />
                            </div>
                        </FormSection>

                        <FormSection
                            title="Tệp báo cáo & đính kèm"
                            description="Tải lên báo cáo kỹ thuật, slide hoặc tệp nén mã nguồn. Tối đa 20 MB mỗi tệp, tối đa 10 tệp."
                        >
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                                <div className="w-full sm:w-56">
                                    <NativeSelect
                                        label="Loại tệp"
                                        value={uploadKind}
                                        disabled={isLocked || uploading}
                                        onChange={(e) =>
                                            setUploadKind(e.target.value as "REPORT" | "SOURCE" | "OTHER")
                                        }
                                        options={FILE_KIND_OPTIONS}
                                    />
                                </div>
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    className="hidden"
                                    disabled={isLocked || uploading}
                                    onChange={handleFileSelect}
                                />
                                <Button
                                    color="secondary"
                                    size="md"
                                    iconLeading={UploadCloud01}
                                    isDisabled={isLocked || files.length >= MAX_FILES}
                                    isLoading={uploading}
                                    onClick={() => fileInputRef.current?.click()}
                                >
                                    Chọn tệp tải lên
                                </Button>
                            </div>

                            {files.length > 0 && (
                                <ul className="flex flex-col gap-2">
                                    {files.map((f, idx) => (
                                        <li
                                            key={`${f.fileKey}-${idx}`}
                                            className="flex items-center justify-between gap-3 rounded-lg bg-secondary px-3 py-2 text-sm"
                                        >
                                            <div className="flex min-w-0 items-center gap-2">
                                                <File06 className="size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                                <span className="truncate font-medium text-primary">{f.fileName}</span>
                                                <span className="tabular shrink-0 text-xs text-tertiary">
                                                    {formatFileSize(f.size)}
                                                </span>
                                            </div>
                                            {!isLocked && (
                                                <Button
                                                    color="tertiary"
                                                    size="sm"
                                                    iconLeading={Trash01}
                                                    onClick={() =>
                                                        setFiles((cur) => cur.filter((_, i) => i !== idx))
                                                    }
                                                >
                                                    Gỡ
                                                </Button>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </FormSection>

                        <FormSection
                            title="Ghi chú bài nộp"
                            description="Tóm tắt cách chạy sản phẩm, tài khoản thử nghiệm hoặc điểm nổi bật bạn muốn hội đồng chú ý."
                        >
                            <div className="flex flex-col gap-1.5">
                                <TextArea
                                    label="Ghi chú"
                                    placeholder="Mô tả ngắn hướng dẫn cài đặt, phạm vi hoàn thành..."
                                    rows={5}
                                    value={notes}
                                    onChange={setNotes}
                                    isDisabled={isLocked}
                                    isInvalid={Boolean(fieldErrors.notes)}
                                />
                                <div className="flex items-center justify-between gap-2">
                                    <FieldError message={fieldErrors.notes} />
                                    <CharCounter value={notes} max={5000} className="ml-auto" />
                                </div>
                            </div>
                        </FormSection>

                        {formError && (
                            <div
                                role="alert"
                                className="mb-4 flex items-start gap-2 rounded-lg border border-error_subtle bg-error-primary/40 p-3 text-sm text-error-primary"
                            >
                                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                                <span>{formError}</span>
                            </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-3 py-4">
                            <p className="text-xs text-tertiary">
                                Bạn có thể nộp lại nhiều lần trước hạn. Bản nộp mới nhất sẽ được chấm.
                            </p>
                            <Button
                                type="submit"
                                color="primary"
                                size="md"
                                isDisabled={isLocked || uploading}
                                isLoading={submitting}
                            >
                                {versions.length > 0 ? `Nộp phiên bản v${versions.length + 1}` : "Nộp bài"}
                            </Button>
                        </div>
                    </form>

                    {/* Lịch sử phiên bản */}
                    <aside className="flex flex-col gap-4 rounded-xl bg-primary p-5 ring-1 ring-secondary">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-md font-semibold text-primary">Lịch sử phiên bản</h2>
                            <Button
                                color="tertiary"
                                size="sm"
                                iconLeading={RefreshCcw01}
                                isLoading={loadingVersions}
                                onClick={refreshVersions}
                            >
                                Làm mới
                            </Button>
                        </div>

                        {versions.length === 0 ? (
                            <p className="py-6 text-center text-sm text-tertiary">
                                Chưa có phiên bản nào được nộp.
                            </p>
                        ) : (
                            <ul className="flex flex-col gap-3">
                                {[...versions].reverse().map((ver) => (
                                    <li
                                        key={ver.version}
                                        className="flex flex-col gap-2.5 rounded-lg bg-secondary/50 p-3.5 ring-1 ring-secondary"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                                <span className="tabular text-sm font-semibold text-primary">
                                                    v{ver.version}
                                                </span>
                                                {ver.isFinal && (
                                                    <Badge color="brand" size="sm">
                                                        Bản đang được chấm
                                                    </Badge>
                                                )}
                                            </div>
                                            <span className="tabular text-xs text-tertiary">
                                                {formatDateTime(ver.submittedAt)}
                                            </span>
                                        </div>

                                        <div className="flex flex-wrap gap-2.5 text-xs">
                                            {ver.repoUrl && (
                                                <a
                                                    href={ver.repoUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 font-semibold text-brand-secondary hover:underline"
                                                >
                                                    Git <LinkExternal01 className="size-3" aria-hidden="true" />
                                                </a>
                                            )}
                                            {ver.demoUrl && (
                                                <a
                                                    href={ver.demoUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 font-semibold text-brand-secondary hover:underline"
                                                >
                                                    Demo <LinkExternal01 className="size-3" aria-hidden="true" />
                                                </a>
                                            )}
                                            {ver.videoUrl && (
                                                <a
                                                    href={ver.videoUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 font-semibold text-brand-secondary hover:underline"
                                                >
                                                    Video <LinkExternal01 className="size-3" aria-hidden="true" />
                                                </a>
                                            )}
                                        </div>

                                        {ver.notes && (
                                            <p className="line-clamp-3 whitespace-pre-wrap text-xs text-secondary">
                                                {ver.notes}
                                            </p>
                                        )}

                                        {ver.files.length > 0 && (
                                            <ul className="flex flex-col gap-1.5 border-t border-secondary pt-2">
                                                {ver.files.map((f) => (
                                                    <li
                                                        key={f.id}
                                                        className="flex items-center justify-between gap-2 text-xs"
                                                    >
                                                        <span className="truncate text-secondary">
                                                            {f.fileName} ({formatFileSize(f.size)})
                                                        </span>
                                                        <Button
                                                            color="link-color"
                                                            size="sm"
                                                            iconLeading={Download01}
                                                            isLoading={downloadingId === f.id}
                                                            onClick={() => handleDownloadSubmissionFile(f.id)}
                                                        >
                                                            Tải
                                                        </Button>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}

                        {versions.length > 0 && (
                            <p className="flex items-center gap-1.5 text-xs text-tertiary">
                                <CheckCircle className="size-3.5 text-fg-success-secondary" aria-hidden="true" />
                                Hội đồng chấm bài dựa trên phiên bản mới nhất trước hạn.
                            </p>
                        )}
                    </aside>
                </Tabs.Panel>

                <Tabs.Panel id="brief" className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_22rem]">
                    <div className="flex flex-col gap-6 rounded-xl bg-primary p-6 ring-1 ring-secondary">
                        {data.contextHtml && (
                            <section className="flex flex-col gap-2">
                                <h2 className="text-md font-semibold text-primary">Bối cảnh</h2>
                                <div
                                    className="prose prose-sm max-w-none text-secondary"
                                    dangerouslySetInnerHTML={{ __html: data.contextHtml }}
                                />
                            </section>
                        )}
                        {data.problemHtml && (
                            <section className="flex flex-col gap-2 border-t border-secondary pt-5">
                                <h2 className="text-md font-semibold text-primary">Đề bài chi tiết</h2>
                                <div
                                    className="prose prose-sm max-w-none text-secondary"
                                    dangerouslySetInnerHTML={{ __html: data.problemHtml }}
                                />
                            </section>
                        )}
                        {data.requirementsHtml && (
                            <section className="flex flex-col gap-2 border-t border-secondary pt-5">
                                <h2 className="text-md font-semibold text-primary">Yêu cầu kỹ thuật</h2>
                                <div
                                    className="prose prose-sm max-w-none text-secondary"
                                    dangerouslySetInnerHTML={{ __html: data.requirementsHtml }}
                                />
                            </section>
                        )}
                        {data.deliverablesHtml && (
                            <section className="flex flex-col gap-2 border-t border-secondary pt-5">
                                <h2 className="text-md font-semibold text-primary">Sản phẩm cần nộp</h2>
                                <div
                                    className="prose prose-sm max-w-none text-secondary"
                                    dangerouslySetInnerHTML={{ __html: data.deliverablesHtml }}
                                />
                            </section>
                        )}
                    </div>

                    <aside className="flex flex-col gap-3 rounded-xl bg-primary p-5 ring-1 ring-secondary">
                        <h2 className="text-md font-semibold text-primary">Tài liệu đính kèm</h2>
                        <AttachmentList attachments={data.attachments} />
                    </aside>
                </Tabs.Panel>
            </Tabs>
        </div>
    );
}
