"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { cx } from "@/utils/cx";
import { useCanvasActive, useThreeCapability } from "./use-three-capability";

const NetworkSceneCanvas = dynamic(() => import("./network-scene-canvas"), {
    ssr: false,
    loading: () => null,
});

export interface NetworkSceneProps {
    className?: string;
}

/**
 * Cảnh 3D giữa trang: mạng kết nối 3 bên Doanh nghiệp – Nhà trường – Sinh viên,
 * chuyển động theo cuộn trang. Có dự phòng tĩnh khi prefers-reduced-motion / máy yếu / không có WebGL.
 */
export function NetworkScene({ className }: NetworkSceneProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const scrollProgressRef = useRef(0.5);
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
        const updateScroll = () => {
            const el = containerRef.current;
            if (!el) return;
            const rect = el.getBoundingClientRect();
            const vh = window.innerHeight || 1;
            const raw = (vh - rect.top) / (vh + rect.height);
            scrollProgressRef.current = Math.max(0, Math.min(1, raw));
        };
        updateScroll();
        window.addEventListener("scroll", updateScroll, { passive: true });
        window.addEventListener("resize", updateScroll, { passive: true });
        return () => {
            window.removeEventListener("scroll", updateScroll);
            window.removeEventListener("resize", updateScroll);
        };
    }, [canUseThree]);

    return (
        <div
            ref={containerRef}
            className={cx(
                "relative h-80 w-full overflow-hidden rounded-2xl border border-secondary bg-gradient-to-br from-secondary via-primary to-brand-primary sm:h-96 dark:from-secondary dark:via-primary dark:to-brand-950",
                className,
            )}
            aria-label="Mạng kết nối ba bên giữa Doanh nghiệp, Nhà trường và Sinh viên"
            role="img"
        >
            {canUseThree ? (
                <NetworkSceneCanvas isActive={isActive} scrollProgressRef={scrollProgressRef} isDark={isDark} />
            ) : (
                <div className="flex h-full w-full items-center justify-center p-6">
                    <div className="grid w-full max-w-md grid-cols-3 gap-3 text-center">
                        <div className="rounded-xl border border-secondary bg-primary/90 p-3.5">
                            <span className="mx-auto mb-2 block size-3 rounded-full bg-brand-solid" />
                            <p className="text-xs font-semibold text-primary">Doanh nghiệp</p>
                            <p className="mt-1 text-xs text-tertiary">Đặt bài toán & chấm điểm</p>
                        </div>
                        <div className="rounded-xl border border-secondary bg-primary/90 p-3.5">
                            <span className="mx-auto mb-2 block size-3 rounded-full bg-primary-solid" />
                            <p className="text-xs font-semibold text-primary">Nhà trường</p>
                            <p className="mt-1 text-xs text-tertiary">Kiểm duyệt & giám sát</p>
                        </div>
                        <div className="rounded-xl border border-secondary bg-primary/90 p-3.5">
                            <span className="mx-auto mb-2 block size-3 rounded-full bg-brand-solid_hover" />
                            <p className="text-xs font-semibold text-primary">Sinh viên</p>
                            <p className="mt-1 text-xs text-tertiary">Giải bài & nhận kết quả</p>
                        </div>
                    </div>
                </div>
            )}

            <div className="pointer-events-none absolute inset-x-4 bottom-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-secondary bg-primary/90 px-3.5 py-2 text-xs text-secondary backdrop-blur-xs">
                <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-brand-solid" aria-hidden="true" />
                    Doanh nghiệp
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-primary-solid dark:bg-white" aria-hidden="true" />
                    Nhà trường
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-brand-solid_hover dark:bg-brand-400" aria-hidden="true" />
                    Sinh viên
                </span>
            </div>
        </div>
    );
}
