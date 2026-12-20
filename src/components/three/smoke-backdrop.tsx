"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { cx } from "@/utils/cx";
import { useCanvasActive, useThreeCapability } from "./use-three-capability";

const SmokeShaderCanvas = dynamic(() => import("./smoke-shader-canvas"), {
    ssr: false,
    loading: () => null,
});

export interface SmokeBackdropProps {
    className?: string;
    /** Lớp phủ đảm bảo tương phản WCAG AA cho chữ phía trên */
    overlayClassName?: string;
}

/**
 * Nền khói đỏ/trắng bằng shader WebGL (Three.js + R3F).
 * - Dự phòng nền gradient tĩnh khi prefers-reduced-motion, máy yếu hoặc không có WebGL.
 * - Dừng vẽ khi ngoài viewport hoặc ẩn tab.
 * - Tải dynamic ssr:false nên nội dung chữ hiển thị tức thì.
 */
export function SmokeBackdrop({ className, overlayClassName }: SmokeBackdropProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const pointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
    const canUseThree = useThreeCapability();
    const isActive = useCanvasActive(containerRef, canUseThree);
    const [isDark, setIsDark] = useState(false);

    useEffect(() => {
        const root = document.documentElement;
        const syncTheme = () => setIsDark(root.classList.contains("dark-mode"));
        syncTheme();
        const observer = new MutationObserver(syncTheme);
        observer.observe(root, { attributes: true, attributeFilter: ["class"] });
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (!canUseThree) return;
        const onPointerMove = (e: PointerEvent) => {
            const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
            const ny = -((e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1);
            pointerRef.current.x = nx;
            pointerRef.current.y = ny;
        };
        window.addEventListener("pointermove", onPointerMove, { passive: true });
        return () => window.removeEventListener("pointermove", onPointerMove);
    }, [canUseThree]);

    return (
        <div
            ref={containerRef}
            aria-hidden="true"
            className={cx(
                "pointer-events-none absolute inset-0 overflow-hidden",
                "bg-gradient-to-br from-primary via-brand-primary to-brand-secondary dark:from-primary dark:via-secondary dark:to-brand-950",
                className,
            )}
        >
            {canUseThree && (
                <div className="absolute inset-0">
                    <SmokeShaderCanvas isActive={isActive} pointerRef={pointerRef} isDark={isDark} />
                </div>
            )}
            <div
                className={cx(
                    "absolute inset-0 bg-gradient-to-r from-primary/92 via-primary/78 to-primary/45 dark:from-primary/92 dark:via-primary/80 dark:to-primary/55",
                    overlayClassName,
                )}
            />
        </div>
    );
}
