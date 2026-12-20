"use client";

import { useState } from "react";
import { Download01, File06 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import type { ChallengeAttachmentItem } from "./types";

function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AttachmentList({ attachments }: { attachments: ChallengeAttachmentItem[] }) {
    const toast = useToast();
    const [loadingId, setLoadingId] = useState<string | null>(null);

    if (attachments.length === 0) {
        return <p className="text-sm text-tertiary">Không có tệp dữ liệu đính kèm.</p>;
    }

    const handleDownload = async (att: ChallengeAttachmentItem) => {
        setLoadingId(att.id);
        try {
            const res = await apiFetch<{ url: string }>(`/api/v1/files/sign?kind=challenge-attachment&id=${encodeURIComponent(att.id)}`);
            if (res?.url) {
                window.open(res.url, "_blank", "noopener,noreferrer");
            }
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setLoadingId(null);
        }
    };

    return (
        <ul className="divide-y divide-secondary rounded-xl border border-secondary bg-primary">
            {attachments.map((att) => (
                <li key={att.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-fg-quaternary">
                            <File06 className="size-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-primary">{att.fileName}</p>
                            <p className="tabular text-xs text-tertiary">{formatFileSize(att.size)}</p>
                        </div>
                    </div>
                    <Button
                        color="secondary"
                        size="sm"
                        iconLeading={Download01}
                        isLoading={loadingId === att.id}
                        onClick={() => handleDownload(att)}
                    >
                        Tải xuống
                    </Button>
                </li>
            ))}
        </ul>
    );
}
