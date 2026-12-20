import { route } from "@/lib/api";
import { userLockSchema } from "@/modules/school/dto";
import { lockStaffAccount } from "@/modules/school/service";

export const POST = route({ roles: ["SCHOOL"], body: userLockSchema }, async ({ actor, params, body }) => {
    await lockStaffAccount(actor, params.id ?? "", body.reason);
    return { locked: true };
});
