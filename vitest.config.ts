import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
    resolve: { alias: { "@": path.resolve(__dirname, "src") } },
    test: {
        environment: "node",
        include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
        exclude: ["tests/e2e/**", "tests/integration/**", "tests/ai/**", "node_modules/**"],
        testTimeout: 20_000,
    },
});
