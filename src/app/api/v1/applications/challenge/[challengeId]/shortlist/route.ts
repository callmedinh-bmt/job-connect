import { z } from "zod";
import { route } from "@/lib/api";
import { shortlist } from "@/modules/application/service";

const shortlistBodySchema = z.object({
    applicationIds: z.array(z.string().uuid()).min(1, "Cần chọn ít nhất một đơn ứng tuyển"),
});

export const POST = route(
    { roles: ["COMPANY"], body: shortlistBodySchema },
    ({ actor, params, body }) => shortlist(actor, params.challengeId!, body.applicationIds),
);
