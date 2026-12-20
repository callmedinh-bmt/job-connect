import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "./auth";
import { db, schema } from "./db";
import { AppError } from "@/modules/common/errors";
import type { MemberRole, UserRole } from "@/modules/common/enums";

/** Người thực hiện thao tác, dùng khắp tầng service và policy. */
export interface Actor {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    /** Chỉ có với COMPANY: các công ty người này thuộc về */
    memberships: { companyId: string; role: MemberRole }[];
    /** Chỉ có với STUDENT */
    studentId: string | null;
    requestId?: string;
}

export async function loadActor(userId: string, requestId?: string): Promise<Actor | null> {
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
    if (!u || u.status === "LOCKED") return null;
    const [memberships, student] = await Promise.all([
        u.role === "COMPANY"
            ? db.select({ companyId: schema.companyMembers.companyId, role: schema.companyMembers.role }).from(schema.companyMembers).where(eq(schema.companyMembers.userId, u.id))
            : Promise.resolve([]),
        u.role === "STUDENT"
            ? db.select({ id: schema.studentProfiles.id }).from(schema.studentProfiles).where(eq(schema.studentProfiles.userId, u.id)).limit(1)
            : Promise.resolve([]),
    ]);
    return { id: u.id, name: u.name, email: u.email, role: u.role, memberships, studentId: student[0]?.id ?? null, requestId };
}

/** Lấy actor hiện tại từ cookie phiên, hoặc null nếu chưa đăng nhập. */
export async function getActor(requestId?: string): Promise<Actor | null> {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) return null;
    return loadActor(session.user.id, requestId);
}

/** Cho Route Handler: ném AppError thay vì chuyển hướng. */
export async function requireActor(roles?: UserRole[], requestId?: string): Promise<Actor> {
    const actor = await getActor(requestId);
    if (!actor) throw new AppError("UNAUTHENTICATED", "Bạn cần đăng nhập");
    if (roles && !roles.includes(actor.role)) throw new AppError("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này");
    return actor;
}

export const homeFor = (role: UserRole) => ({ STUDENT: "/student", COMPANY: "/company", SCHOOL: "/school" })[role];

/** Cho Server Component / layout: chuyển hướng khi thiếu quyền (chỉ để điều hướng, quyền thật kiểm ở service). */
export async function requirePageActor(role: UserRole): Promise<Actor> {
    const actor = await getActor();
    if (!actor) redirect(`/login?next=${encodeURIComponent(homeFor(role))}`);
    if (actor.role !== role) redirect(homeFor(actor.role));
    return actor;
}
