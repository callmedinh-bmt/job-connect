import { z } from "zod";
import { route } from "@/lib/api";
import { rejectApplications } from "@/modules/application/service";

const rejectBodySchema = z.object({
    applicationIds: z.array(z.string().uuid()).min(1, "Cần chọn ít nhất một đơn ứng tuyển"),
    reason: z.string().trim().min(1, "Bắt buộc nhập lý do từ chối").max(1000),
});

export const POST = route(
    { roles: ["COMPANY"], body: rejectBodySchema },
    ({ actor, params, body }) => rejectApplications(actor, params.challengeId!, body.applicationIds, body.reason),
);
