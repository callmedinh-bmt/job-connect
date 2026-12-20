/** Kiểm tra biến môi trường ngay khi server khởi động: thiếu biến thì dừng và báo rõ tên biến. */
export async function register() {
    if (process.env.NEXT_RUNTIME === "nodejs" && process.env.SKIP_ENV_VALIDATION !== "true") {
        const { parseEnv } = await import("./lib/env");
        parseEnv();
    }
}
