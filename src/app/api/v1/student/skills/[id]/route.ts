import { route } from "@/lib/api";
import { updateSkillSchema } from "@/modules/student/dto";
import { deleteSkill, updateSkill } from "@/modules/student/service";

export const PATCH = route(
    { roles: ["STUDENT"], body: updateSkillSchema },
    async ({ actor, params, body }) => updateSkill(actor, params.id ?? "", body),
);

export const DELETE = route(
    { roles: ["STUDENT"] },
    async ({ actor, params }) => deleteSkill(actor, params.id ?? ""),
);
