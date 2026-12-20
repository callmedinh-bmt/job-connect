import { expect, test } from "@playwright/test";
import { apiOk, loginAs, runToPublished, sql } from "./helpers";

test("phúc tra: sinh viên gửi → doanh nghiệp trả lời → nhà trường giải quyết → sinh viên thấy trạng thái", async ({ browser }) => {
    test.setTimeout(120_000);
    const st = await loginAs(browser, "student");
    const co = await loginAs(browser, "company");
    const sc = await loginAs(browser, "school");
    let challengeId = "";
    let applicationId = "";
    const appealStatus = async () => (await sql<{ status: string }>("select status from appeals where application_id=$1", [applicationId]))[0]?.status;
        try {
        ({ challengeId, applicationId } = await runToPublished({ co: co.page, sc: sc.page, st: st.page }, `E2E phúc tra ${Date.now()}`));
        // Sinh viên thấy kết quả đã công bố và gửi phúc tra qua giao diện
        await st.page.goto(`/student/results/${applicationId}`);
        await expect(st.page.getByText("Bài làm tốt, cần bổ sung kiểm thử.")).toBeVisible();
        await st.page.getByRole("button", { name: "Gửi yêu cầu phúc tra" }).click();
        await expect(st.page.getByText(/Vui lòng nhập lý do phúc tra/)).toBeVisible();
        await st.page.getByLabel("Lý do yêu cầu phúc tra").fill("Tiêu chí Độ đúng đắn: bài nộp đã có đủ kiểm thử, xin xem xét lại điểm.");
        await st.page.getByRole("button", { name: "Gửi yêu cầu phúc tra" }).click();
        await expect.poll(appealStatus).toBe("OPEN");
        const [appeal] = await sql<{ id: string }>("select id from appeals where application_id=$1", [applicationId]);

        // Gửi lần hai bị chặn (mỗi bài nộp một lần)
        const dup = await st.page.request.fetch(`/api/v1/grading/applications/${applicationId}/appeals`, { method: "POST", headers: { "content-type": "application/json" }, data: JSON.stringify({ reason: "lần hai" }) });
        expect(dup.status()).toBe(409);

        // Doanh nghiệp trả lời
        await apiOk(co.page, "POST", `/api/v1/grading/appeals/${appeal!.id}/reply`, { reply: "Đã rà soát lại, điểm giữ nguyên vì thiếu kiểm thử tích hợp." });
        await co.page.goto(`/company/challenges/${challengeId}/ranking`);
        await expect(co.page.getByText("Đã rà soát lại, điểm giữ nguyên vì thiếu kiểm thử tích hợp.")).toBeVisible();

        // Nhà trường giải quyết qua giao diện: thiếu nội dung bị chặn, rồi ADJUSTED kèm lý do
        await sc.page.goto(`/school/appeals/${appeal!.id}`);
        await sc.page.getByRole("button", { name: "Gửi quyết định" }).click();
        await expect(sc.page.getByText("Bắt buộc nhập nội dung quyết định")).toBeVisible();
        expect(await appealStatus()).not.toMatch(/RESOLVED/);
        await sc.page.locator("select").selectOption("ADJUSTED");
        await sc.page.getByRole("textbox", { name: /Nội dung quyết định/ }).fill("Đã đối chiếu: tiêu chí Độ đúng đắn cần điều chỉnh tăng điểm.");
        await sc.page.getByRole("button", { name: "Gửi quyết định" }).click();
        await sc.page.getByRole("dialog").getByRole("button", { name: "Gửi quyết định" }).click();
        await expect.poll(appealStatus).toBe("RESOLVED_ADJUSTED");

        // Sinh viên thấy trạng thái và quyết định
        await st.page.goto(`/student/results/${applicationId}`);
        await expect(st.page.getByText("Đã đối chiếu: tiêu chí Độ đúng đắn cần điều chỉnh tăng điểm.")).toBeVisible();
    } finally {
        await st.context.close();
        await co.context.close();
        await sc.context.close();
    }
});
