import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, pool, schema } from "@/lib/db";
import { newId } from "@/lib/ids";

const argsSchema = z.object({
    email: z.string().trim().email("Email không hợp lệ"),
    name: z.string().trim().min(2, "Họ tên tối thiểu 2 ký tự").max(120),
});

function parseArgv(argv: string[]): { email?: string; name?: string } {
    const out: { email?: string; name?: string } = {};
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i]!;
        if (arg.startsWith("--email=")) {
            out.email = arg.slice("--email=".length);
        } else if (arg === "--email" && i + 1 < argv.length) {
            out.email = argv[++i];
        } else if (arg.startsWith("--name=")) {
            out.name = arg.slice("--name=".length);
        } else if (arg === "--name" && i + 1 < argv.length) {
            out.name = argv[++i];
        }
    }
    return out;
}

async function main() {
    const rawArgs = parseArgv(process.argv.slice(2));
    const parsed = argsSchema.safeParse(rawArgs);
    if (!parsed.success) {
        console.error("Cách dùng: pnpm create-school-admin --email <email> --name <tên>");
        for (const issue of parsed.error.issues) {
            console.error(`- ${issue.path.join(".")}: ${issue.message}`);
        }
        process.exit(1);
    }

    const email = parsed.data.email.toLowerCase();
    const name = parsed.data.name;
    const envPassword = process.env.SCHOOL_ADMIN_PASSWORD;
    const generated = !envPassword;
    const password = envPassword || randomBytes(18).toString("base64url");

    if (password.length < 8) {
        console.error("Lỗi: SCHOOL_ADMIN_PASSWORD phải dài tối thiểu 8 ký tự.");
        process.exit(1);
    }

    const [existing] = await db
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.email, email))
        .limit(1);
    if (existing) {
        console.error(`Lỗi: Email ${email} đã tồn tại trong hệ thống.`);
        process.exit(1);
    }

    const hashedPassword = await hashPassword(password);
    const userId = newId();
    const now = new Date();

    await db.transaction(async (tx) => {
        await tx.insert(schema.users).values({
            id: userId,
            name,
            email,
            emailVerified: true,
            role: "SCHOOL",
            status: "ACTIVE",
            createdAt: now,
            updatedAt: now,
        });
        await tx.insert(schema.accounts).values({
            id: newId(),
            accountId: userId,
            providerId: "credential",
            userId,
            password: hashedPassword,
            createdAt: now,
            updatedAt: now,
        });
        await tx.insert(schema.auditLogs).values({
            id: newId(),
            actorId: null,
            action: "identity.create_school_admin",
            entityType: "user",
            entityId: userId,
            after: { role: "SCHOOL", emailVerified: true },
        });
    });

    console.log(JSON.stringify({ level: "INFO", module: "create-school-admin", userId, role: "SCHOOL" }));
    if (generated) {
        console.log(`Mật khẩu tạm thời (chỉ hiển thị một lần): ${password}`);
    }
}

main()
    .catch((err) => {
        console.error("Tạo tài khoản SCHOOL thất bại:", err instanceof Error ? err.message : String(err));
        process.exitCode = 1;
    })
    .finally(async () => {
        await pool.end().catch(() => undefined);
    });
