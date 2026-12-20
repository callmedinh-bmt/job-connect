import { route } from "@/lib/api";
import { skillUpdateSchema } from "@/modules/school/dto";
import { deleteSkill, updateSkill } from "@/modules/school/service";

export const PATCH = route({ roles: ["SCHOOL"], body: skillUpdateSchema }, async ({ actor, params, body }) => {
    await updateSkill(actor, params.id ?? "", body);
    return { updated: true };
});

export const DELETE = route({ roles: ["SCHOOL"] }, async ({ actor, params }) => {
    await deleteSkill(actor, params.id ?? "");
    return { deleted: true };
});
