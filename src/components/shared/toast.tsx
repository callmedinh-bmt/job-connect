"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle, InfoCircle, XClose } from "@untitledui/icons";
import { cx } from "@/utils/cx";

type ToastKind = "success" | "error" | "info";
interface ToastItem { id: number; kind: ToastKind; message: string }

interface ToastApi {
    success: (message: string) => void;
    error: (message: string) => void;
    info: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const DURATION_MS: Record<ToastKind, number> = { success: 4000, info: 5000, error: 8000 };
const ICON = { success: CheckCircle, error: AlertCircle, info: InfoCircle } as const;
const ICON_COLOR: Record<ToastKind, string> = { success: "text-fg-success-secondary", error: "text-fg-error-secondary", info: "text-fg-brand-secondary" };
const PREFIX: Record<ToastKind, string> = { success: "Thành công", error: "Lỗi", info: "Thông báo" };

/** Bọc ứng dụng một lần ở layout gốc; dùng useToast() để gọi thông báo. */
export function Toaster({ children }: { children: ReactNode }) {
    const [items, setItems] = useState<ToastItem[]>([]);
    const nextId = useRef(1);

    const dismiss = useCallback((id: number) => setItems((cur) => cur.filter((t) => t.id !== id)), []);

    const push = useCallback(
        (kind: ToastKind, message: string) => {
            const id = nextId.current++;
            setItems((cur) => [...cur.slice(-3), { id, kind, message }]);
            window.setTimeout(() => dismiss(id), DURATION_MS[kind]);
        },
        [dismiss],
    );

    const api = useMemo<ToastApi>(
        () => ({ success: (m) => push("success", m), error: (m) => push("error", m), info: (m) => push("info", m) }),
        [push],
    );

    return (
        <ToastContext.Provider value={api}>
            {children}
            {/* Vùng aria-live luôn có trong DOM để trình đọc màn hình đọc được thông báo mới */}
            <div role="region" aria-label="Thông báo" aria-live="polite" aria-relevant="additions" className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex flex-col items-end gap-2 sm:left-auto sm:w-96">
                {items.map((t) => {
                    const Icon = ICON[t.kind];
                    return (
                        <div key={t.id} role={t.kind === "error" ? "alert" : "status"} className={cx("pointer-events-auto flex w-full items-start gap-3 rounded-xl bg-primary p-4 shadow-lg ring-1 ring-secondary", "animate-in fade-in slide-in-from-bottom-2 duration-200")}>
                            <Icon className={cx("mt-0.5 size-5 shrink-0", ICON_COLOR[t.kind])} aria-hidden="true" />
                            <p className="flex-1 text-sm text-secondary">
                                <span className="sr-only">{PREFIX[t.kind]}: </span>
                                {t.message}
                            </p>
                            <button type="button" onClick={() => dismiss(t.id)} aria-label="Đóng thông báo" className="rounded-md p-0.5 text-fg-quaternary outline-brand transition hover:text-fg-quaternary_hover focus-visible:outline-2 focus-visible:outline-offset-2">
                                <XClose className="size-4" aria-hidden="true" />
                            </button>
                        </div>
                    );
                })}
            </div>
        </ToastContext.Provider>
    );
}

export function useToast(): ToastApi {
    const ctx = useContext(ToastContext);
    if (!ctx) throw new Error("useToast phải được dùng bên trong <Toaster>");
    return ctx;
}
