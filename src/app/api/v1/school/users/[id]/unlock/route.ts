import { route } from "@/lib/api";
import { userLockSchema } from "@/modules/school/dto";
import { unlockUser } from "@/modules/school/service";

export const POST = route({ roles: ["SCHOOL"], body: userLockSchema }, async ({ actor, params, body }) => {
    await unlockUser(actor, params.id ?? "", body.reason);
    return { unlocked: true };
});
