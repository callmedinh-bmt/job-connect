"use client";

import { useEffect, useRef, useState } from "react";
import { Download01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import type { ExportKind } from "@/modules/report/export";

export interface ExportButtonProps {
    kind: ExportKind;
    params?: Record<string, unknown>;
    label?: string;
    color?: "primary" | "secondary" | "tertiary";
    size?: "sm" | "md" | "lg";
    isDisabled?: boolean;
    className?: string;
}

interface ExportJobStatus {
    id: string;
    kind: string;
    status: "PENDING" | "DONE" | "FAILED";
    downloadUrl?: string;
    error?: string;
}

const POLL_INTERVAL_MS = 1200;
const MAX_POLL_ATTEMPTS = 35;

/** Nút xuất Excel dùng chung: tạo job qua POST /api/v1/exports, thăm dò trạng thái rồi tải tệp. */
export function ExportButton({
    kind,
    params,
    label = "Xuất Excel",
    color = "secondary",
    size = "md",
    isDisabled = false,
    className,
}: ExportButtonProps) {
    const toast = useToast();
    const [exporting, setExporting] = useState(false);
    const mountedRef = useRef(true);
    const timerRef = useRef<number | null>(null);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            if (timerRef.current !== null) {
                window.clearTimeout(timerRef.current);
                timerRef.current = null;
            }
        };
    }, []);

    const sleep = (ms: number) =>
        new Promise<void>((resolve) => {
            timerRef.current = window.setTimeout(() => {
                timerRef.current = null;
                resolve();
            }, ms);
        });

    const handleExport = async () => {
        if (exporting || isDisabled) return;
        setExporting(true);
        try {
            const created = await apiFetch<{ id: string }>("/api/v1/exports", {
                method: "POST",
                body: { kind, params: params ?? {} },
            });

            for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt++) {
                if (!mountedRef.current) return;
                const job = await apiFetch<ExportJobStatus>(`/api/v1/exports/${created.id}`);
                if (!mountedRef.current) return;

                if (job.status === "DONE" && job.downloadUrl) {
                    const link = document.createElement("a");
                    link.href = job.downloadUrl;
                    link.target = "_blank";
                    link.rel = "noopener noreferrer";
                    document.body.appendChild(link);
                    link.click();
                    link.remove();
                    toast.success("Đã tạo tệp Excel và bắt đầu tải xuống.");
                    return;
                }

                if (job.status === "FAILED") {
                    toast.error(job.error || "Không tạo được tệp Excel. Vui lòng thử lại.");
                    return;
                }

                await sleep(POLL_INTERVAL_MS);
            }

            if (mountedRef.current) {
                toast.info("Tệp Excel đang được xử lý lâu hơn dự kiến. Vui lòng thử lại sau ít phút.");
            }
        } catch (err) {
            if (mountedRef.current) {
                toast.error(describeError(err));
            }
        } finally {
            if (mountedRef.current) {
                setExporting(false);
            }
        }
    };

    return (
        <Button
            type="button"
            color={color}
            size={size}
            iconLeading={Download01}
            isLoading={exporting}
            isDisabled={isDisabled}
            onClick={handleExport}
            className={className}
        >
            {exporting ? "Đang xuất..." : label}
        </Button>
    );
}
