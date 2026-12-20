import pino from "pino";

/** Logger JSON duy nhất của hệ thống. Các khóa nhạy cảm bị che trước khi ghi. */
export const logger = pino({
    level: process.env.LOG_LEVEL || "info",
    base: { app: "jobconnect" },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label.toUpperCase() }) },
    redact: {
        paths: [
            "password", "*.password", "token", "*.token", "authorization", "*.authorization",
            "cookie", "*.cookie", "email", "*.email", "phone", "*.phone", "secret", "*.secret",
            "req.headers.authorization", "req.headers.cookie",
        ],
        censor: "[REDACTED]",
    },
});

export function moduleLogger(module: string, bindings: Record<string, unknown> = {}) {
    return logger.child({ module, ...bindings });
}
