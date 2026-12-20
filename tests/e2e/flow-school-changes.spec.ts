import { expect, test } from "@playwright/test";
import { api, apiOk, loginAs, sql, validDraft } from "./helpers";

test("nhà trường yêu cầu sửa (bắt buộc lý do) → doanh nghiệp sửa, gửi lại → nhà trường duyệt", async ({ browser }) => {
    test.setTimeout(120_000);
    const title = `E2E yêu cầu sửa ${Date.now()}`;
    const co = await loginAs(browser, "company");
    const sc = await loginAs(browser, "school");
    try {
        // Doanh nghiệp tạo bản nháp qua API, rồi gửi duyệt qua giao diện
        const { id } = await apiOk(co.page, "POST", "/api/v1/challenges", await validDraft(title));
        await co.page.goto(`/company/challenges/${id}`);
        await co.page.getByRole("button", { name: "Gửi duyệt" }).click();
        await co.page.getByRole("dialog").getByRole("button", { name: "Gửi duyệt" }).click();
        await expect.poll(async () => (await sql<{ status: string }>("select status from challenges where id=$1", [id]))[0]?.status).toBe("PENDING_REVIEW");

        // Nhà trường: chọn "Yêu cầu chỉnh sửa", để trống lý do → bị chặn
        await sc.page.goto(`/school/reviews/${id}`);
        await sc.page.getByRole("button", { name: "Yêu cầu chỉnh sửa" }).click();
        await sc.page.getByRole("button", { name: /Gửi quyết định/ }).click();
        await expect(sc.page.getByText("Bắt buộc nhập lý do quyết định.")).toBeVisible();
        expect((await sql<{ status: string }>("select status from challenges where id=$1", [id]))[0]?.status).toBe("PENDING_REVIEW");

        // API cũng chặn khi thiếu lý do
        const noReason = await api(sc.page, "POST", `/api/v1/challenges/${id}/review`, { decision: "REQUEST_CHANGES", reason: "   " });
        expect(noReason.status).toBe(400);

        // Nhập lý do và gửi
        const reason = "Cần làm rõ khối lượng công việc và tiêu chí chấm điểm.";
        await sc.page.getByLabel(/Lý do quyết định/).fill(reason);
        await sc.page.getByRole("button", { name: /Gửi quyết định/ }).click();
        await sc.page.getByRole("dialog").getByRole("button").filter({ hasNotText: /hủy|đóng/i }).last().click();
        await expect.poll(async () => (await sql<{ status: string }>("select status from challenges where id=$1", [id]))[0]?.status).toBe("CHANGES_REQUESTED");

        // Doanh nghiệp thấy lý do, sửa nội dung và gửi lại
        await co.page.goto(`/company/challenges/${id}`);
        await expect(co.page.getByText(reason).first()).toBeVisible();
        await apiOk(co.page, "PATCH", `/api/v1/challenges/${id}`, { ...(await validDraft(title)), summary: "Đã sửa theo nhận xét của nhà trường" });
        await co.page.reload();
        await co.page.getByRole("button", { name: "Gửi duyệt" }).click();
        await co.page.getByRole("dialog").getByRole("button", { name: "Gửi duyệt" }).click();
        await expect.poll(async () => (await sql<{ status: string }>("select status from challenges where id=$1", [id]))[0]?.status).toBe("PENDING_REVIEW");

        // Nhà trường duyệt
        await sc.page.goto(`/school/reviews/${id}`);
        await sc.page.getByLabel(/Lý do quyết định/).fill("Đã đáp ứng các nhận xét, đồng ý duyệt.");
        await sc.page.getByRole("button", { name: /Gửi quyết định: Đã duyệt/ }).click();
        await sc.page.getByRole("dialog").getByRole("button").filter({ hasNotText: /hủy|đóng/i }).last().click();
        await expect.poll(async () => (await sql<{ status: string }>("select status from challenges where id=$1", [id]))[0]?.status).toBe("APPROVED");
    } finally {
        await co.context.close();
        await sc.context.close();
    }
});
