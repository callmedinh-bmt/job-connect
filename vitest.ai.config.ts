import path from "node:path";
import { defineConfig } from "vitest/config";

/** Kiểm thử AI so khớp với model Xenova/multilingual-e5-small thật trong MODEL_CACHE_DIR. */
export default defineConfig({
    resolve: { alias: { "@": path.resolve(__dirname, "src") } },
    test: {
        environment: "node",
        include: ["tests/ai/**/*.test.ts"],
        testTimeout: 180_000,
        hookTimeout: 180_000,
        env: {
            MODEL_CACHE_DIR: process.env.MODEL_CACHE_DIR ?? "./.cache/models",
            HF_HUB_OFFLINE: process.env.HF_HUB_OFFLINE ?? "1",
            MODEL_DOWNLOAD: process.env.MODEL_DOWNLOAD ?? "0",
        },
    },
});
