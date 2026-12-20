import { route } from "@/lib/api";
import { userLockSchema } from "@/modules/school/dto";
import { lockUser } from "@/modules/school/service";

export const POST = route({ roles: ["SCHOOL"], body: userLockSchema }, async ({ actor, params, body }) => {
    await lockUser(actor, params.id ?? "", body.reason);
    return { locked: true };
});
