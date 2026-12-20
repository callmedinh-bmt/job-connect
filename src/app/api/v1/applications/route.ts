import { z } from "zod";
import { route } from "@/lib/api";
import { applySchema } from "@/modules/application/dto";
import { listStudentApplications } from "@/modules/application/queries";
import { apply } from "@/modules/application/service";

const createApplicationSchema = applySchema.extend({
    challengeId: z.string().uuid("Mã bài toán không hợp lệ"),
});

export const GET = route(
    { roles: ["STUDENT"] },
    ({ actor }) => listStudentApplications(actor),
);

export const POST = route(
    { roles: ["STUDENT"], body: createApplicationSchema, status: 201 },
    ({ actor, body }) => {
        const { challengeId, ...input } = body;
        return apply(actor, challengeId, input);
    },
);
