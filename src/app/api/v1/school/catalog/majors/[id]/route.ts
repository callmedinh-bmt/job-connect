import { route } from "@/lib/api";
import { majorUpdateSchema } from "@/modules/school/dto";
import { deleteMajor, updateMajor } from "@/modules/school/service";

export const PATCH = route({ roles: ["SCHOOL"], body: majorUpdateSchema }, async ({ actor, params, body }) => {
    await updateMajor(actor, params.id ?? "", body);
    return { updated: true };
});

export const DELETE = route({ roles: ["SCHOOL"] }, async ({ actor, params }) => {
    await deleteMajor(actor, params.id ?? "");
    return { deleted: true };
});
