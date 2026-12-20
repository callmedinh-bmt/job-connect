import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { type Actor, requireActor } from "./session";
import { moduleLogger } from "./logger";
import { rateLimit } from "./redis";
import { newId } from "./ids";
import { AppError } from "@/modules/common/errors";
import type { UserRole } from "@/modules/common/enums";

const log = moduleLogger("api");

export interface RouteCtx<TBody, TQuery> {
    actor: Actor;
    body: TBody;
    query: TQuery;
    params: Record<string, string>;
    requestId: string;
    req: Request;
}

interface RouteOpts<TBody, TQuery> {
    /** Vai trò được phép; bỏ trống = chỉ cần đăng nhập. Dùng `public: true` cho endpoint không cần đăng nhập */
    roles?: UserRole[];
    public?: boolean;
    body?: ZodType<TBody>;
    query?: ZodType<TQuery>;
    /** Giới hạn tần suất theo người dùng (hoặc IP khi public): [số lần, cửa sổ giây] */
    limit?: { bucket: string; max: number; windowSeconds: number };
    status?: number;
}

/**
 * Chống CSRF cho thao tác ghi: cookie phiên là SameSite=Lax nên thêm một lớp kiểm tra Origin/Sec-Fetch-Site.
 * Yêu cầu không có Origin (gọi từ server, công cụ) không phải do trình duyệt khởi tạo nên được chấp nhận.
 */
async function assertSameOrigin(req: Request): Promise<void> {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
    const h = await headers();
    if (h.get("sec-fetch-site") === "cross-site") throw new AppError("FORBIDDEN", "Yêu cầu từ trang web khác không được chấp nhận");
    const origin = h.get("origin");
    if (!origin) return;
    const host = h.get("x-forwarded-host") ?? h.get("host");
    let originHost: string;
    try {
        originHost = new URL(origin).host;
    } catch {
        throw new AppError("FORBIDDEN", "Nguồn yêu cầu không hợp lệ");
    }
    if (originHost !== host) throw new AppError("FORBIDDEN", "Yêu cầu từ trang web khác không được chấp nhận");
}

export function errorBody(code: string, message: string, requestId: string, fields?: Record<string, string>) {
    return { error: { code, message, ...(fields ? { fields } : {}), requestId } };
}

function zodFields(e: ZodError): Record<string, string> {
    const out: Record<string, string> = {};
    for (const i of e.issues) out[i.path.join(".") || "_"] ??= i.message;
    return out;
}

/**
 * Bọc Route Handler: kiểm tra đầu vào, gọi service, trả kết quả. Nghiệp vụ nằm ở service.
 * Lỗi API theo một dạng { error: { code, message, fields?, requestId } }.
 */
export function route<TBody = unknown, TQuery = unknown, TOut = unknown>(
    opts: RouteOpts<TBody, TQuery>,
    handler: (ctx: RouteCtx<TBody, TQuery>) => Promise<TOut>,
) {
    return async (req: Request, ctx: { params: Promise<Record<string, string>> }): Promise<Response> => {
        const requestId = (await headers()).get("x-request-id") ?? newId();
        const started = Date.now();
        try {
            await assertSameOrigin(req);
            const actor = opts.public ? ({ id: "", name: "", email: "", role: "STUDENT", memberships: [], studentId: null, requestId } as Actor) : await requireActor(opts.roles, requestId);
            if (opts.limit) {
                const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
                const rl = await rateLimit(opts.limit.bucket, opts.public ? ip : actor.id, opts.limit.max, opts.limit.windowSeconds);
                if (!rl.ok) throw new AppError("RATE_LIMITED", `Thao tác quá nhanh, thử lại sau ${rl.retryAfter} giây`);
            }
            const params = await ctx.params;
            let body = undefined as TBody;
            if (opts.body) {
                const raw = await req.json().catch(() => { throw new AppError("VALIDATION", "Nội dung gửi lên không phải JSON hợp lệ"); });
                body = opts.body.parse(raw);
            }
            const url = new URL(req.url);
            const query = (opts.query ? opts.query.parse(Object.fromEntries(url.searchParams)) : undefined) as TQuery;
            const data = await handler({ actor, body, query, params, requestId, req });
            log.info({ requestId, method: req.method, path: url.pathname, ms: Date.now() - started }, "request ok");
            if (data instanceof Response) return data;
            return NextResponse.json({ data }, { status: opts.status ?? 200, headers: { "x-request-id": requestId } });
        } catch (e) {
            if (e instanceof ZodError) {
                return NextResponse.json(errorBody("VALIDATION", "Dữ liệu không hợp lệ", requestId, zodFields(e)), { status: 400, headers: { "x-request-id": requestId } });
            }
            if (e instanceof AppError) {
                log.warn({ requestId, code: e.code, msg: e.message }, "request rejected");
                const res = NextResponse.json(errorBody(e.code, e.message, requestId, e.fields), { status: e.status, headers: { "x-request-id": requestId } });
                return res;
            }
            log.error({ requestId, err: e instanceof Error ? { message: e.message, stack: e.stack } : String(e) }, "request failed");
            return NextResponse.json(errorBody("INTERNAL", "Có lỗi xảy ra, vui lòng thử lại", requestId), { status: 500, headers: { "x-request-id": requestId } });
        }
    };
}
