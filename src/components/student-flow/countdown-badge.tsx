"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Clock } from "@untitledui/icons";
import { BadgeWithIcon } from "@/components/base/badges/badges";
import { cx } from "@/utils/cx";

export interface CountdownBadgeProps {
    /** Hạn chót dạng ISO string. */
    deadlineIso: string | null;
    /** Thời gian máy chủ lúc render (ISO string) để tính độ lệch đồng hồ client. */
    serverNowIso: string;
    /** Nhãn đứng trước, ví dụ "Hạn nộp". */
    prefix?: string;
    /** Hiển thị chi tiết tới giây (phù hợp cho trang làm bài). */
    precise?: boolean;
    /** Gọi một lần khi đếm ngược chạm 0. */
    onExpire?: () => void;
    className?: string;
}

function formatRemaining(ms: number, precise: boolean): string {
    if (ms <= 0) return "Đã quá hạn";
    const totalSeconds = Math.floor(ms / 1000);
    const days = Math.floor(totalSeconds / 86_400);
    const hours = Math.floor((totalSeconds % 86_400) / 3_600);
    const minutes = Math.floor((totalSeconds % 3_600) / 60);
    const seconds = totalSeconds % 60;

    if (days >= 2) {
        return precise ? `Còn ${days} ngày ${hours} giờ` : `Còn ${days} ngày`;
    }
    if (days === 1) {
        return `Còn 1 ngày ${hours} giờ`;
    }
    if (hours > 0) {
        return precise
            ? `Còn ${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
            : `Còn ${hours} giờ ${minutes} phút`;
    }
    if (precise) {
        return `Còn ${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    }
    return `Còn ${Math.max(1, minutes)} phút`;
}

export function CountdownBadge({
    deadlineIso,
    serverNowIso,
    prefix,
    precise = false,
    onExpire,
    className,
}: CountdownBadgeProps) {
    const expiredNotifiedRef = useRef(false);
    const [elapsedMs, setElapsedMs] = useState(0);

    useEffect(() => {
        if (!deadlineIso) return;
        const baseClientNow = Date.now();
        const baseRemaining = Date.parse(deadlineIso) - Date.parse(serverNowIso);
        expiredNotifiedRef.current = baseRemaining <= 0;

        const tick = () => {
            const nextElapsed = Math.max(0, Date.now() - baseClientNow);
            setElapsedMs(nextElapsed);
            if (baseRemaining - nextElapsed <= 0 && !expiredNotifiedRef.current) {
                expiredNotifiedRef.current = true;
                onExpire?.();
            }
        };

        const intervalMs = precise ? 1000 : 30_000;
        const id = window.setInterval(tick, intervalMs);
        return () => window.clearInterval(id);
    }, [deadlineIso, serverNowIso, precise, onExpire]);

    if (!deadlineIso) {
        return <span className="text-xs text-tertiary">Chưa ấn định hạn</span>;
    }

    const remainingMs = Date.parse(deadlineIso) - Date.parse(serverNowIso) - elapsedMs;
    const expired = remainingMs <= 0;
    const urgent = !expired && remainingMs <= 24 * 3_600_000;
    const text = formatRemaining(remainingMs, precise);
    const label = prefix ? `${prefix}: ${text}` : text;

    return (
        <BadgeWithIcon
            size="sm"
            color={expired ? "error" : urgent ? "warning" : "gray"}
            iconLeading={expired || urgent ? AlertTriangle : Clock}
            className={cx("tabular", className)}
        >
            {label}
        </BadgeWithIcon>
    );
}
