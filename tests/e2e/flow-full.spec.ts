import { expect, test, type Page } from "@playwright/test";
import { apiOk, gradeAll, loginAs, openChallenge, sql, validDraft } from "./helpers";

const status = async (id: string) => (await sql<{ status: string }>("select status from challenges where id=$1", [id]))[0]?.status;
const confirm = (page: Page, name: string | RegExp) => page.getByRole("dialog").getByRole("button", { name }).click();

test("luồng đầy đủ 3 vai trò: tạo → duyệt → ứng tuyển → chọn → nộp → chấm → công bố → sinh viên xem kết quả", async ({ browser }) => {
    test.setTimeout(120_000);
    const title = `E2E luồng đầy đủ ${Date.now()}`;
    const co = await loginAs(browser, "company");
    const sc = await loginAs(browser, "school");
    const st = await loginAs(browser, "student");
    try {
        // 1. Doanh nghiệp tạo bản nháp (API; wizard quá dài) và gửi duyệt qua giao diện
        const { id } = await apiOk(co.page, "POST", "/api/v1/challenges", await validDraft(title));
        await co.page.goto(`/company/challenges/${id}`);
        await co.page.getByRole("button", { name: "Gửi duyệt" }).click();
        await confirm(co.page, "Gửi duyệt");
        await expect.poll(() => status(id)).toBe("PENDING_REVIEW");

        // 2. Nhà trường duyệt qua giao diện
        await sc.page.goto(`/school/reviews/${id}`);
        await sc.page.getByLabel(/Lý do quyết định/).fill("Đề bài rõ ràng, tiêu chí minh bạch.");
        await sc.page.getByRole("button", { name: /Gửi quyết định: Đã duyệt/ }).click();
        await confirm(sc.page, /^(?!.*(Hủy|Đóng)).*$/);
        await expect.poll(() => status(id)).toBe("APPROVED");

        // 3. APPROVED→OPEN do scheduler (worker không chạy khi test) → giả lập bằng SQL
        await openChallenge(id);

        // 4. Sinh viên ứng tuyển qua giao diện
        await st.page.goto(`/challenges/${id}`);
        await st.page.getByText(/Tôi đồng ý với điều khoản sở hữu bài làm/).click();
        await st.page.getByText(/Tôi đồng ý cho xử lý dữ liệu hồ sơ/).click();
        await st.page.getByRole("button", { name: "Gửi đơn ứng tuyển" }).click();
        let appId = "";
        await expect.poll(async () => (appId = (await sql<{ id: string }>("select id from applications where challenge_id=$1", [id]))[0]?.id ?? "")).not.toBe("");

        // 5. Doanh nghiệp chọn vào vòng làm bài (giao diện), rồi chuyển bước (nút advance)
        await co.page.goto(`/company/challenges/${id}/applicants`);
        await co.page.getByRole("checkbox", { name: "Chọn tất cả ứng viên trên trang này" }).check({ force: true });
        await co.page.getByRole("button", { name: /Chọn vào vòng làm bài \(1\)/ }).click();
        await confirm(co.page, "Xác nhận chọn");
        await expect.poll(async () => (await sql<{ status: string }>("select status from applications where id=$1", [appId]))[0]?.status).toBe("SHORTLISTED");

        for (const [label, next] of [["Đóng nhận đơn & lọc hồ sơ", "SCREENING"], ["Bắt đầu vòng làm bài", "IN_PROGRESS"]] as const) {
            await co.page.goto(`/company/challenges/${id}`);
            await co.page.getByRole("button", { name: label }).click();
            await confirm(co.page, label);
            await expect.poll(() => status(id)).toBe(next);
        }

        // 6. Sinh viên nộp bài qua giao diện
        await st.page.goto(`/student/workspace/${appId}`);
        await st.page.getByLabel("Liên kết mã nguồn (Git)").fill("https://github.com/example/e2e-flow");
        await st.page.getByRole("button", { name: "Nộp bài", exact: true }).click();
        await expect.poll(async () => (await sql<{ status: string }>("select status from applications where id=$1", [appId]))[0]?.status).toBe("SUBMITTED");

        // 7. Doanh nghiệp đóng nộp bài sang chấm điểm (giao diện), phân công và chấm
        await co.page.goto(`/company/challenges/${id}`);
        await co.page.getByRole("button", { name: "Đóng nộp bài & sang chấm điểm" }).click();
        await confirm(co.page, "Đóng nộp bài & sang chấm điểm");
        await expect.poll(() => status(id)).toBe("GRADING");
        await gradeAll(co.page, id, appId, 9);
        await co.page.goto(`/company/challenges/${id}/grading/${appId}`);
        await expect(co.page.locator("body")).not.toContainText(/Application error|Internal Server Error/);

        // 8. Xếp hạng → chọn → công bố (giao diện)
        await co.page.goto(`/company/challenges/${id}/ranking`);
        await co.page.getByRole("checkbox", { name: /Chọn ứng viên / }).first().check({ force: true });
        await co.page.getByRole("button", { name: /Chọn ứng viên \(1\)/ }).click();
        await expect.poll(async () => (await sql<{ status: string }>("select status from applications where id=$1", [appId]))[0]?.status).toBe("SELECTED");
        await co.page.getByRole("button", { name: "Công bố kết quả" }).click();
        await confirm(co.page, "Công bố kết quả ngay");
        await expect.poll(() => status(id)).toBe("CLOSED");

        // 9. Sinh viên thấy điểm, thứ hạng và nhận xét
        await st.page.goto(`/student/results/${appId}`);
        await expect(st.page.getByText("#1 / 1 bài")).toBeVisible();
        await expect(st.page.getByText("9,00 / 10").first()).toBeVisible();
        await expect(st.page.getByText("Bài làm đáp ứng yêu cầu.").first()).toBeVisible();
    } finally {
        await co.context.close();
        await sc.context.close();
        await st.context.close();
    }
});
