import { z } from "zod";

const bool = z.enum(["true", "false"]).transform((v) => v === "true");

const schema = z.object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_URL: z.string().url(),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1),
    BETTER_AUTH_SECRET: z.string().min(32, "phải dài ít nhất 32 ký tự"),
    FILE_SIGN_SECRET: z.string().min(32, "phải dài ít nhất 32 ký tự"),
    SMTP_HOST: z.string().min(1),
    SMTP_PORT: z.coerce.number().int().positive(),
    MAIL_FROM: z.string().min(3),
    MAILPIT_API_URL: z.string().optional(),
    STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
    STORAGE_LOCAL_DIR: z.string().default("./storage"),
    S3_ENDPOINT: z.string().optional(),
    S3_PUBLIC_ENDPOINT: z.string().optional(),
    S3_REGION: z.string().optional(),
    S3_BUCKET: z.string().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    RETENTION_DAYS: z.coerce.number().int().min(0).default(7),
    MODEL_CACHE_DIR: z.string().default("./.cache/models"),
    AI_ENABLED: bool.default(true),
    EXPLANATION_PROVIDER: z.enum(["template"]).default("template"),
    RATE_LIMIT_DISABLED: bool.default(false),
});

export type Env = z.infer<typeof schema>;

/** Kiểm tra biến môi trường; thiếu hoặc sai thì dừng và nêu rõ tên biến. */
export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
    const parsed = schema.safeParse(source);
    if (parsed.success) return parsed.data;
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Cấu hình môi trường không hợp lệ:\n${lines.join("\n")}\nXem .env.example.`);
}

let cached: Env | undefined;

/** Truy cập có kiểm tra, chỉ chạy một lần. Lúc build (SKIP_ENV_VALIDATION=true) trả giá trị mặc định rỗng. */
export const env: Env = new Proxy({} as Env, {
    get(_t, prop: string) {
        if (!cached) {
            if (process.env.SKIP_ENV_VALIDATION === "true") {
                return (process.env as Record<string, string | undefined>)[prop];
            }
            cached = parseEnv();
        }
        return cached[prop as keyof Env];
    },
});
