"use client";

import { useCallback, useRef, useState } from "react";
import { ApiError, apiFetch, type ApiRequestInit, type FieldErrors } from "@/lib/api-client";

export { ApiError, apiFetch };
export type { FieldErrors };

type Method = "POST" | "PUT" | "PATCH" | "DELETE";

interface MutationState {
    isLoading: boolean;
    error: ApiError | null;
    fieldErrors: FieldErrors;
}

/**
 * Hook cho thao tác ghi: có trạng thái loading, chống bấm đôi (bỏ qua lệnh gọi khi đang chạy),
 * giữ lỗi chung và lỗi theo ô để hiện ngay tại form.
 */
export function useApiMutation<TBody = unknown, TResult = unknown>(endpoint: string, method: Method = "POST") {
    const [state, setState] = useState<MutationState>({ isLoading: false, error: null, fieldErrors: {} });
    const inFlight = useRef(false);

    const run = useCallback(
        async (body?: TBody, init: ApiRequestInit = {}): Promise<TResult | undefined> => {
            if (inFlight.current) return undefined;
            inFlight.current = true;
            setState({ isLoading: true, error: null, fieldErrors: {} });
            try {
                const result = await apiFetch<TResult>(endpoint, { ...init, method, body });
                setState({ isLoading: false, error: null, fieldErrors: {} });
                return result;
            } catch (e) {
                const err = e instanceof ApiError ? e : new ApiError(0, { code: "UNKNOWN", message: "Có lỗi xảy ra. Vui lòng thử lại." });
                setState({ isLoading: false, error: err, fieldErrors: err.fields });
                throw err;
            } finally {
                inFlight.current = false;
            }
        },
        [endpoint, method],
    );

    const reset = useCallback(() => setState({ isLoading: false, error: null, fieldErrors: {} }), []);

    return { ...state, run, reset };
}

/** Hiện thông báo lỗi dễ đọc, kèm mã yêu cầu để người dùng báo cho quản trị. */
export function describeError(e: unknown): string {
    if (e instanceof ApiError) return e.requestId ? `${e.message} (mã yêu cầu: ${e.requestId})` : e.message;
    return "Có lỗi xảy ra. Vui lòng thử lại.";
}
