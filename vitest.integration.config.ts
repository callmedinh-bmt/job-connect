import path from "node:path";
import { defineConfig } from "vitest/config";

/** Integration test: cần PostgreSQL và Redis thật (docker compose up postgres redis). */
export default defineConfig({
    resolve: { alias: { "@": path.resolve(__dirname, "src") } },
    test: {
        environment: "node",
        include: ["tests/integration/**/*.test.ts"],
        testTimeout: 60_000,
        hookTimeout: 60_000,
        fileParallelism: false,
        setupFiles: ["tests/integration/setup.ts"],
    },
});
