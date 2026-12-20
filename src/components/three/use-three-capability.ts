"use client";

import type { RefObject } from "react";
import { useEffect, useState } from "react";

function detectWebGLSupport(): boolean {
    if (typeof window === "undefined") return false;
    try {
        const canvas = document.createElement("canvas");
        const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
        if (!gl) return false;
        const ext = gl.getExtension("WEBGL_lose_context");
        ext?.loseContext();
        return true;
    } catch {
        return false;
    }
}

/**
 * Kiểm tra điều kiện bật Three.js:
 * - Tắt khi prefers-reduced-motion: reduce
 * - Tắt trên máy yếu (hardwareConcurrency <= 2)
 * - Tắt khi trình duyệt không hỗ trợ WebGL
 * Luôn trả về false ở lần render đầu để chữ hero hiện ngay và tránh lệch hydration.
 */
export function useThreeCapability(): boolean {
    const [enabled, setEnabled] = useState(false);
    const [deferredReady, setDeferredReady] = useState(false);

    useEffect(() => {
        const media = window.matchMedia("(prefers-reduced-motion: reduce)");
        const cores = navigator.hardwareConcurrency;
        const isWeakDevice = typeof cores === "number" && cores > 0 && cores <= 2;
        const hasWebGL = detectWebGLSupport();

        const update = () => {
            setEnabled(!media.matches && !isWeakDevice && hasWebGL);
        };

        update();
        media.addEventListener("change", update);
        return () => media.removeEventListener("change", update);
    }, []);

    // Hoãn nạp Three.js tới khi trang đã tải xong và người dùng đã đọc được nội dung,
    // để không chặn luồng chính lúc đầu (ảnh hưởng điểm hiệu năng trên mobile).
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const start = () => {
            timer = setTimeout(() => setDeferredReady(true), 4000);
        };
        if (document.readyState === "complete") start();
        else window.addEventListener("load", start, { once: true });
        return () => {
            window.removeEventListener("load", start);
            if (timer) clearTimeout(timer);
        };
    }, []);

    return enabled && deferredReady;
}

/**
 * Dừng vẽ WebGL khi phần tử nằm ngoài vùng nhìn thấy (IntersectionObserver)
 * hoặc khi tab trình duyệt đang bị ẩn (visibilitychange).
 */
export function useCanvasActive(containerRef: RefObject<HTMLElement | null>, enabled: boolean): boolean {
    const [inView, setInView] = useState(true);
    const [tabVisible, setTabVisible] = useState(true);

    useEffect(() => {
        if (!enabled) return;

        const handleVisibility = () => {
            setTabVisible(document.visibilityState === "visible");
        };
        handleVisibility();
        document.addEventListener("visibilitychange", handleVisibility);

        const el = containerRef.current;
        if (!el || typeof IntersectionObserver === "undefined") {
            return () => document.removeEventListener("visibilitychange", handleVisibility);
        }

        const observer = new IntersectionObserver(
            (entries) => {
                const entry = entries[0];
                if (entry) setInView(entry.isIntersecting);
            },
            { rootMargin: "120px 0px" },
        );
        observer.observe(el);

        return () => {
            observer.disconnect();
            document.removeEventListener("visibilitychange", handleVisibility);
        };
    }, [containerRef, enabled]);

    return enabled && inView && tabVisible;
}
