import { NextResponse, type NextRequest } from "next/server";

const PROTECTED_PREFIX = /^\/(student|company|school)(\/|$)/;
const SESSION_COOKIES = ["better-auth.session_token", "__Secure-better-auth.session_token"] as const;

/**
 * Proxy chuyển hướng sớm khi người dùng chưa có cookie phiên Better Auth.
 * Đây CHỈ là chuyển hướng UX; kiểm tra quyền thật luôn nằm ở requirePageActor / service.
 */
export function proxy(request: NextRequest) {
    const { pathname, search } = request.nextUrl;
    if (!PROTECTED_PREFIX.test(pathname)) {
        return NextResponse.next();
    }

    const hasSessionCookie = SESSION_COOKIES.some((name) => Boolean(request.cookies.get(name)?.value));
    if (hasSessionCookie) {
        return NextResponse.next();
    }

    const loginUrl = new URL("/login", request.url);
    const nextTarget = `${pathname}${search}`;
    if (nextTarget.startsWith("/") && !nextTarget.startsWith("//")) {
        loginUrl.searchParams.set("next", nextTarget);
    }
    return NextResponse.redirect(loginUrl);
}

export const config = {
    matcher: [
        "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff|woff2)$).*)",
    ],
};
