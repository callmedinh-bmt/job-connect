import { test } from "@playwright/test";
import { DEMO, login, type DemoRole } from "./helpers";

// Chụp trang chủ và dashboard 3 vai trò ở 375px và 1280px vào .screens/ để tự xem lại.
const SIZES = [
    { name: "375", width: 375, height: 800 },
    { name: "1280", width: 1280, height: 800 },
];

for (const size of SIZES) {
    test(`ảnh chụp ${size.name}px`, async ({ page }) => {
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.goto("/", { waitUntil: "networkidle" });
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `.screens/home-${size.name}.png`, fullPage: true });
        await page.goto("/login", { waitUntil: "networkidle" });
        await page.screenshot({ path: `.screens/login-${size.name}.png` });
        for (const role of Object.keys(DEMO) as DemoRole[]) {
            await login(page, role);
            await page.goto(DEMO[role].home, { waitUntil: "networkidle" });
            await page.screenshot({ path: `.screens/${role}-${size.name}.png`, fullPage: true });
            await page.context().clearCookies();
        }
    });
}
