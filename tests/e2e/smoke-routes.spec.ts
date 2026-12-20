import { expect, test } from "@playwright/test";
import { collectConsoleErrors, DEMO, login, type DemoRole } from "./helpers";

// Mở mọi mục menu của từng vai trò: không 404, không 500, không lỗi console.
const ROUTES: Record<"public" | DemoRole, string[]> = {
    public: ["/", "/challenges", "/companies", "/login", "/register", "/forgot-password"],
    student: [
        "/student", "/student/challenges", "/student/profile", "/student/applications", "/student/results",
        "/student/interviews", "/student/saved", "/student/notifications", "/student/settings",
    ],
    company: [
        "/company", "/company/challenges", "/company/challenges/new", "/company/reports",
        "/company/profile", "/company/members", "/company/notifications",
    ],
    school: [
        "/school", "/school/reviews", "/school/companies", "/school/students", "/school/monitoring",
        "/school/appeals", "/school/ai", "/school/reports", "/school/admin", "/school/notifications",
    ],
};

async function visitAll(page: import("@playwright/test").Page, routes: string[]) {
    const problems: string[] = [];
    const errors = collectConsoleErrors(page);
    for (const path of routes) {
        errors.length = 0;
        const res = await page.goto(path, { waitUntil: "networkidle" }).catch((e) => {
            problems.push(`${path}: điều hướng lỗi ${String(e).slice(0, 120)}`);
            return null;
        });
        if (!res) continue;
        if (res.status() >= 400) problems.push(`${path}: HTTP ${res.status()}`);
        const body = (await page.locator("body").innerText()).slice(0, 4000);
        if (/Application error|Internal Server Error|This page could not be found|Unhandled Runtime Error/i.test(body)) problems.push(`${path}: trang báo lỗi`);
        if (errors.length) problems.push(`${path}: console: ${errors.join(" | ")}`);
    }
    return problems;
}

test("trang công khai không lỗi", async ({ page }) => {
    expect(await visitAll(page, ROUTES.public)).toEqual([]);
});

for (const role of ["student", "company", "school"] as const) {
    test(`vai trò ${role}: mọi mục menu mở được`, async ({ page }) => {
        await login(page, role);
        expect(await visitAll(page, ROUTES[role])).toEqual([]);
        expect(DEMO[role].home).toBeTruthy();
    });
}
