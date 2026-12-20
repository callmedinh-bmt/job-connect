import { Client } from "pg";
import { expect, test, type Page } from "@playwright/test";
import { collectConsoleErrors, login } from "./helpers";

const DB_URL = process.env.DATABASE_URL ?? "postgres://jobconnect:jobconnect@localhost:5432/jobconnect";

async function one(sql: string, params: unknown[] = []): Promise<string | null> {
    const c = new Client({ connectionString: DB_URL });
    await c.connect();
    try {
        const r = await c.query(sql, params);
        return (r.rows[0]?.id as string | undefined) ?? null;
    } finally {
        await c.end();
    }
}

async function check(page: Page, paths: (string | null)[]) {
    const problems: string[] = [];
    const errors = collectConsoleErrors(page);
    for (const path of paths) {
        if (!path) continue;
        errors.length = 0;
        const res = await page.goto(path, { waitUntil: "networkidle" }).catch(() => null);
        if (!res) { problems.push(`${path}: không mở được`); continue; }
        if (res.status() >= 400) problems.push(`${path}: HTTP ${res.status()}`);
        const body = (await page.locator("body").innerText()).slice(0, 4000);
        if (/Application error|Internal Server Error|This page could not be found|Unhandled Runtime Error/i.test(body)) problems.push(`${path}: trang báo lỗi`);
        if (errors.length) problems.push(`${path}: console: ${errors.join(" | ")}`);
    }
    return problems;
}

test("công khai: chi tiết bài toán và doanh nghiệp", async ({ page }) => {
    const ch = await one("select id from challenges where status in ('OPEN','SCREENING','IN_PROGRESS') order by created_at limit 1");
    const co = await one("select slug as id from companies where status='VERIFIED' limit 1");
    expect(await check(page, [ch && `/challenges/${ch}`, co && `/companies/${co}`])).toEqual([]);
});

test("sinh viên: chi tiết đơn, làm bài, kết quả, bài toán có điểm phù hợp", async ({ page }) => {
    const sid = await one("select s.id from student_profiles s join users u on u.id=s.user_id where u.email='student.demo@ptit.example'");
    const ch = await one("select id from challenges where status in ('OPEN','SCREENING','IN_PROGRESS') order by created_at limit 1");
    const shortlisted = await one("select id from applications where student_id=$1 and status in ('SHORTLISTED','SUBMITTED') limit 1", [sid]);
    const published = await one("select a.id from applications a join results r on r.application_id=a.id where a.student_id=$1 and r.published_at is not null limit 1", [sid]);
    const anyApp = await one("select id from applications where student_id=$1 limit 1", [sid]);
    await login(page, "student");
    expect(
        await check(page, [
            ch && `/challenges/${ch}`,
            anyApp && `/student/applications/${anyApp}`,
            shortlisted && `/student/workspace/${shortlisted}`,
            published && `/student/results/${published}`,
        ]),
    ).toEqual([]);
});

test("doanh nghiệp: bài toán, ứng viên, chấm bài, xếp hạng, phỏng vấn", async ({ page }) => {
    const co = "(select cm.company_id from company_members cm join users u on u.id=cm.user_id where u.email='company.demo@ptit.example' limit 1)";
    const grading = await one(`select id from challenges where company_id=${co} and status='GRADING' limit 1`);
    const closed = await one(`select id from challenges where company_id=${co} and status='CLOSED' limit 1`);
    const draft = await one(`select id from challenges where company_id=${co} and status in ('DRAFT','CHANGES_REQUESTED') limit 1`);
    const open = await one(`select id from challenges where company_id=${co} and status in ('OPEN','SCREENING','IN_PROGRESS') limit 1`);
    const gApp = grading && (await one("select id from submissions where application_id in (select id from applications where challenge_id=$1) limit 1", [grading]).then(async (x) => x && (await one("select application_id as id from submissions where id=$1", [x]))));
    await login(page, "company");
    const paths: (string | null)[] = [];
    for (const id of [grading, closed, draft, open]) {
        if (!id) continue;
        paths.push(`/company/challenges/${id}`, `/company/challenges/${id}/applicants`, `/company/challenges/${id}/grading`, `/company/challenges/${id}/ranking`, `/company/challenges/${id}/interviews`);
    }
    if (draft) paths.push(`/company/challenges/${draft}/edit`);
    if (grading && gApp) paths.push(`/company/challenges/${grading}/grading/${gApp}`, `/company/challenges/${grading}/applicants/${gApp}`);
    expect(await check(page, paths)).toEqual([]);
});

test("nhà trường: duyệt, doanh nghiệp, phúc tra chi tiết", async ({ page }) => {
    const review = await one("select id from challenges where status='PENDING_REVIEW' limit 1");
    const co = await one("select id from companies limit 1");
    const appeal = await one("select id from appeals limit 1");
    await login(page, "school");
    expect(await check(page, [review && `/school/reviews/${review}`, co && `/school/companies/${co}`, appeal && `/school/appeals/${appeal}`])).toEqual([]);
});
