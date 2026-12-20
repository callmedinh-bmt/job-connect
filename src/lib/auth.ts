import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { renderMail } from "./mailer";
import { db, schema } from "./db";
import { newId } from "./ids";
import { enqueue } from "./queue";
import { moduleLogger } from "./logger";
import { redis } from "./redis";
import { registerContext } from "@/modules/identity/register-context";

const log = moduleLogger("auth");
const isProd = process.env.NODE_ENV === "production";

/** Lưu phiên ở Redis (đọc nhanh) và PostgreSQL (nguồn sự thật). Redis lỗi thì bỏ qua, quay về PostgreSQL. */
const secondaryStorage = {
    async get(key: string) {
        try { return await redis.get(`auth:${key}`); } catch { return null; }
    },
    async set(key: string, value: string, ttl?: number) {
        try {
            if (ttl) await redis.set(`auth:${key}`, value, "EX", ttl);
            else await redis.set(`auth:${key}`, value);
        } catch (e) { log.warn({ err: (e as Error).message }, "session cache set failed"); }
    },
    async getAndDelete(key: string) {
        try { return await redis.getdel(`auth:${key}`); } catch { return null; }
    },
    /** Đếm nguyên tử cho rate limit của Better Auth; TTL chỉ đặt lúc tạo khóa. */
    async increment(key: string, ttl: number) {
        const k = `auth:${key}`;
        const n = await redis.incr(k);
        if (n === 1) await redis.expire(k, ttl);
        return n;
    },
    async delete(key: string) {
        try { await redis.del(`auth:${key}`); } catch (e) { log.warn({ err: (e as Error).message }, "session cache delete failed"); }
    },
};

function mailJob(to: string, title: string, body: string, url: string, label: string) {
    const { html, text } = renderMail({ title, body, actionUrl: url, actionLabel: label });
    return enqueue("mail.send", { to, subject: title, html, text });
}

export const auth = betterAuth({
    baseURL: process.env.APP_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    appName: process.env.NEXT_PUBLIC_APP_NAME || "JobConnect",
    database: drizzleAdapter(db, {
        provider: "pg",
        schema: { user: schema.users, session: schema.sessions, account: schema.accounts, verification: schema.verifications },
    }),
    secondaryStorage,
    session: { storeSessionInDatabase: true, expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    emailAndPassword: {
        enabled: true,
        minPasswordLength: 8,
        maxPasswordLength: 128,
        requireEmailVerification: true,
        autoSignIn: false,
        sendResetPassword: async ({ user, url }) => {
            await mailJob(user.email, "Đặt lại mật khẩu", "Bạn vừa yêu cầu đặt lại mật khẩu. Liên kết có hiệu lực trong 1 giờ. Nếu không phải bạn, hãy bỏ qua email này.", url, "Đặt lại mật khẩu");
        },
    },
    emailVerification: {
        sendOnSignUp: true,
        autoSignInAfterVerification: true,
        sendVerificationEmail: async ({ user, url }) => {
            await mailJob(user.email, "Xác minh email", "Chào mừng bạn đến với JobConnect. Hãy xác minh email để bắt đầu.", url, "Xác minh email");
        },
    },
    user: {
        additionalFields: {
            role: { type: "string", required: false, defaultValue: "STUDENT", input: false },
            status: { type: "string", required: false, defaultValue: "ACTIVE", input: false },
        },
    },
    advanced: {
        database: { generateId: () => newId() },
        useSecureCookies: isProd,
        defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure: isProd },
    },
    rateLimit: { enabled: process.env.RATE_LIMIT_DISABLED !== "true", window: 60, max: 30, storage: "secondary-storage" },
    databaseHooks: {
        user: {
            create: {
                before: async (user) => {
                    const ctx = registerContext.getStore();
                    return { data: { ...user, role: ctx?.role ?? "STUDENT" } };
                },
            },
        },
        session: {
            create: {
                before: async (session) => {
                    const [u] = await db.select({ status: schema.users.status }).from(schema.users).where(eq(schema.users.id, session.userId)).limit(1);
                    if (u?.status === "LOCKED") throw new Error("Tài khoản đã bị khóa");
                    return { data: session };
                },
                after: async (session) => {
                    await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, session.userId));
                },
            },
        },
    },
    plugins: [nextCookies()],
});

export type Auth = typeof auth;
