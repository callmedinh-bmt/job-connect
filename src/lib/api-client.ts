/** Gọi API JSON từ trình duyệt. Lỗi trả về dạng { error: { code, message, fields?, requestId } } được đổi thành ApiError. */

export type FieldErrors = Record<string, string>;

export interface ApiErrorBody {
    code: string;
    message: string;
    fields?: Record<string, string | string[]>;
    requestId?: string;
}

export class ApiError extends Error {
    readonly status: number;
    readonly code: string;
    readonly fields: FieldErrors;
    readonly requestId?: string;

    constructor(status: number, body: ApiErrorBody) {
        super(body.message);
        this.name = "ApiError";
        this.status = status;
        this.code = body.code;
        this.requestId = body.requestId;
        this.fields = Object.fromEntries(Object.entries(body.fields ?? {}).map(([k, v]) => [k, Array.isArray(v) ? (v[0] ?? "") : v]));
    }
}

const NETWORK_ERROR: ApiErrorBody = { code: "NETWORK_ERROR", message: "Không kết nối được máy chủ. Hãy kiểm tra mạng và thử lại." };

async function parseError(res: Response): Promise<ApiError> {
    try {
        const json = (await res.json()) as { error?: ApiErrorBody };
        if (json.error?.message) return new ApiError(res.status, json.error);
    } catch {
        // Phản hồi không phải JSON (ví dụ lỗi từ proxy): dùng thông báo chung bên dưới.
    }
    return new ApiError(res.status, { code: "UNKNOWN", message: "Có lỗi xảy ra. Vui lòng thử lại." });
}

export interface ApiRequestInit extends Omit<RequestInit, "body"> {
    body?: unknown;
    /** Khóa chống gọi lặp cho thao tác tạo/sửa quan trọng. */
    idempotencyKey?: string;
}

export async function apiFetch<T = unknown>(path: string, init: ApiRequestInit = {}): Promise<T> {
    const { body, idempotencyKey, headers, ...rest } = init;
    let res: Response;
    try {
        res = await fetch(path, {
            credentials: "same-origin",
            ...rest,
            headers: {
                Accept: "application/json",
                ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
                ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
                ...headers,
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });
    } catch {
        throw new ApiError(0, NETWORK_ERROR);
    }
    if (!res.ok) throw await parseError(res);
    if (res.status === 204) return undefined as T;
    // Route Handler bọc kết quả trong { data }; bóc ra để component dùng trực tiếp.
    const json = (await res.json()) as { data?: T } | T;
    return (json && typeof json === "object" && "data" in json ? (json as { data: T }).data : json) as T;
}
