import { Client } from "pg";
import { expect, type Browser, type Page } from "@playwright/test";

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

const DB_URL = process.env.DATABASE_URL ?? "postgres://jobconnect:jobconnect@localhost:5432/jobconnect";

/** Chạy một câu SQL (chỉ dùng để tra id/giả lập scheduler trong test). */
export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
    const c = new Client({ connectionString: DB_URL });
    await c.connect();
    try {
        return (await c.query(text, params)).rows as T[];
    } finally {
        await c.end();
    }
}

/** Gọi API v1 bằng phiên đăng nhập hiện tại của page; trả về { status, data, error }. */
export async function api(page: Page, method: "GET" | "POST" | "PUT" | "PATCH", path: string, body?: unknown) {
    const res = await page.request.fetch(path, {
        method,
        headers: { "content-type": "application/json" },
        data: body === undefined ? undefined : JSON.stringify(body),
    });
    // Dữ liệu trả về khác nhau theo từng route nên để any ở lớp hỗ trợ test.
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    const json = (await res.json().catch(() => ({}))) as { data?: any; error?: { code: string; message: string; fields?: Record<string, string> } };
    return { status: res.status(), data: json.data, error: json.error };
}

/** Như api() nhưng ném lỗi kèm nội dung khi không phải 2xx. */
export async function apiOk(page: Page, method: "GET" | "POST" | "PUT" | "PATCH", path: string, body?: unknown) {
    const r = await api(page, method, path, body);
    if (r.status >= 300) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.error)}`);
    return r.data;
}

export const HOUR = 3_600_000;

/** Bản nháp bài toán hợp lệ để gửi duyệt; mốc thời gian: đang mở nhận đơn, hạn ứng tuyển/bắt đầu làm bài sau 1 ngày. */
export async function validDraft(title: string) {
    const [skill] = await sql<{ id: string }>("select id from skills where name='Python' limit 1");
    const now = Date.now();
    return {
        title,
        summary: "Bài toán kiểm thử E2E",
        field: "Công nghệ thông tin",
        position: "Thực tập sinh",
        workMode: "REMOTE",
        location: "Hà Nội",
        context: "Bối cảnh kiểm thử luồng E2E.",
        problem: "Xây dựng một dịch vụ nhỏ xử lý dữ liệu và trả kết quả đúng đặc tả.",
        requirements: "Biết Python cơ bản.",
        deliverables: "Mã nguồn kèm báo cáo ngắn.",
        benefitType: "Trợ cấp",
        benefitMin: 1_000_000,
        benefitMax: 2_000_000,
        benefitsText: "Trợ cấp hằng tháng.",
        ipOwnership: "STUDENT",
        ipTermsText: "",
        estimatedHours: 8,
        candidateSlots: 3,
        positions: 1,
        opensAt: new Date(now - 2 * HOUR).toISOString(),
        applyDeadline: new Date(now + 24 * HOUR).toISOString(),
        workStartsAt: new Date(now + 24 * HOUR).toISOString(),
        submitDeadline: new Date(now + 72 * HOUR).toISOString(),
        gpaFilterEnabled: false,
        minGpa: null,
        targetYears: [],
        targetMajorIds: [],
        hoursPerWeek: null,
        skills: [{ skillId: skill!.id, kind: "REQUIRED", level: 3 }],
        criteria: [
            { name: "Độ đúng đắn", description: "Kết quả đúng đặc tả", category: "Kỹ thuật", weight: 40 },
            { name: "Chất lượng mã", description: "Dễ đọc, có test", category: "Kỹ thuật", weight: 30 },
            { name: "Báo cáo", description: "Trình bày rõ ràng", category: "Giao tiếp", weight: 30 },
        ],
    };
}

/** Đăng nhập bằng một ngữ cảnh trình duyệt mới (phiên riêng) để dùng nhiều vai trò trong một test. */
export async function loginAs(browser: import("@playwright/test").Browser, role: DemoRole) {
    const context = await browser.newContext({ locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh", baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000" });
    const page = await context.newPage();
    await login(page, role);
    return { context, page };
}

export const COMPANY_EMAIL = "company.demo@ptit.example";

/** Giả lập scheduler: APPROVED→OPEN khi opensAt đã qua (worker không chạy trong môi trường test). */
export async function openChallenge(id: string) {
    await sql("update challenges set status='OPEN', updated_at=now() where id=$1 and status='APPROVED' and opens_at <= now()", [id]);
    expect((await sql<{ status: string }>("select status from challenges where id=$1", [id]))[0]?.status).toBe("OPEN");
}

/** Chấm đủ mọi tiêu chí bằng người chấm là chủ doanh nghiệp demo, rồi hoàn tất phiếu chấm. */
export async function gradeAll(company: Page, challengeId: string, applicationId: string, score = 8) {
    const [user] = await sql<{ id: string }>("select id from users where email=$1", [COMPANY_EMAIL]);
    const criteria = await sql<{ id: string }>("select id from challenge_criteria where challenge_id=$1 order by position", [challengeId]);
    await apiOk(company, "POST", `/api/v1/grading/challenges/${challengeId}/assign`, { graderIds: [user!.id] });
    await apiOk(company, "PUT", `/api/v1/grading/applications/${applicationId}/scores`, {
        entries: criteria.map((c) => ({ criterionId: c.id, score, comment: "Bài làm đáp ứng yêu cầu." })),
    });
    await apiOk(company, "POST", `/api/v1/grading/applications/${applicationId}/finish`);
}

/**
 * Chạy toàn bộ vòng đời bằng API (không kiểm thử giao diện) tới khi kết quả được công bố.
 * Dùng cho các kịch bản chỉ cần dữ liệu đầu vào đã công bố (ví dụ phúc tra).
 */
export async function runToPublished(sessions: { co: Page; sc: Page; st: Page }, title: string) {
    const { co, sc, st } = { co: { page: sessions.co }, sc: { page: sessions.sc }, st: { page: sessions.st } };
    {
        const { id } = await apiOk(co.page, "POST", "/api/v1/challenges", await validDraft(title));
        await apiOk(co.page, "POST", `/api/v1/challenges/${id}/submit-review`);
        await apiOk(sc.page, "POST", `/api/v1/challenges/${id}/review`, { decision: "APPROVE", reason: "Đạt yêu cầu." });
        await openChallenge(id);
        const created = await apiOk(st.page, "POST", "/api/v1/applications", {
            challengeId: id,
            motivation: "Quan tâm bài toán.",
            cvId: null,
            consents: { dataProcessing: true, ipTerms: true, retainProfile: false, termsVersion: "1" },
        });
        // API trả { applicationId } (docs/API.md ghi { id })
        const app = { id: (created.applicationId ?? created.id) as string };
        await apiOk(co.page, "POST", `/api/v1/applications/challenge/${id}/shortlist`, { applicationIds: [app.id] });
        await apiOk(co.page, "POST", `/api/v1/challenges/${id}/advance`, { to: "SCREENING" });
        await apiOk(co.page, "POST", `/api/v1/challenges/${id}/advance`, { to: "IN_PROGRESS" });
        await apiOk(st.page, "POST", `/api/v1/submissions/${app.id}`, { repoUrl: "https://github.com/example/e2e", notes: "Bài nộp E2E" });
        await apiOk(co.page, "POST", `/api/v1/challenges/${id}/advance`, { to: "GRADING" });
        await gradeAll(co.page, id, app.id);
        await apiOk(co.page, "POST", `/api/v1/grading/challenges/${id}/select`, { applicationIds: [app.id] });
        await apiOk(co.page, "POST", `/api/v1/grading/challenges/${id}/publish`, { feedback: { [app.id]: "Bài làm tốt, cần bổ sung kiểm thử." } });
        return { challengeId: id as string, applicationId: app.id as string };
    }
}
