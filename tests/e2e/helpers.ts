import { expect, type Page } from "@playwright/test";

export const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD ?? "Demo@12345";
export const DEMO = {
    student: { email: "student.demo@ptit.example", home: "/student" },
    company: { email: "company.demo@ptit.example", home: "/company" },
    school: { email: "school.demo@ptit.example", home: "/school" },
} as const;
export type DemoRole = keyof typeof DEMO;

export async function login(page: Page, role: DemoRole) {
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(DEMO[role].email);
    await page.getByLabel(/mật khẩu/i).first().fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: /đăng nhập/i }).click();
    await page.waitForURL(new RegExp(`${DEMO[role].home}`), { timeout: 30_000 });
    await expect(page).toHaveURL(new RegExp(DEMO[role].home));
}

/** Gom lỗi console (loại nhiễu của HMR/devtools) để báo cùng với trang gây lỗi. */
export function collectConsoleErrors(page: Page): string[] {
    const errors: string[] = [];
    page.on("console", (msg) => {
        if (msg.type() !== "error") return;
        const text = msg.text();
        if (/favicon|Download the React DevTools|\[HMR\]|Failed to load resource: the server responded with a status of 40[134]/.test(text)) return;
        errors.push(text.slice(0, 400));
    });
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 400)}`));
    return errors;
}
