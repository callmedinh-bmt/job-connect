import { defineConfig, devices } from "@playwright/test";

// Chạy với app đã bật sẵn (docker compose up hoặc pnpm dev); đổi địa chỉ qua E2E_BASE_URL.
export default defineConfig({
    testDir: "tests/e2e",
    timeout: 90_000,
    expect: { timeout: 15_000 },
    fullyParallel: false,
    workers: 1,
    retries: 0,
    reporter: [["list"]],
    use: {
        baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
        trace: "retain-on-failure",
        screenshot: "only-on-failure",
        locale: "vi-VN",
        timezoneId: "Asia/Ho_Chi_Minh",
    },
    projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
