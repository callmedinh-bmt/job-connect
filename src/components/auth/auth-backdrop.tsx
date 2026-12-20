"use client";

import { SmokeBackdrop } from "@/components/three/smoke-backdrop";

/**
 * Nền khói đỏ/trắng 3D dành riêng cho khung bên phải trang đăng nhập/đăng ký.
 * Tự động chuyển về gradient tĩnh khi prefers-reduced-motion, máy yếu hoặc không có WebGL.
 */
export function AuthBackdrop() {
    return (
        <SmokeBackdrop
            className="z-0"
            overlayClassName="bg-gradient-to-b from-primary/88 via-primary/72 to-primary/90 dark:from-primary/90 dark:via-primary/78 dark:to-primary/92"
        />
    );
}
