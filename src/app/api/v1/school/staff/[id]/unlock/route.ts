import { route } from "@/lib/api";
import { userLockSchema } from "@/modules/school/dto";
import { unlockStaffAccount } from "@/modules/school/service";

export const POST = route({ roles: ["SCHOOL"], body: userLockSchema }, async ({ actor, params, body }) => {
    await unlockStaffAccount(actor, params.id ?? "", body.reason);
    return { unlocked: true };
});
