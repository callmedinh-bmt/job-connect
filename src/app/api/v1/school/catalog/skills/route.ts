import { route } from "@/lib/api";
import { skillCreateSchema, skillFilterSchema } from "@/modules/school/dto";
import { createSkill, listSkills } from "@/modules/school/service";

export const GET = route({ roles: ["SCHOOL"], query: skillFilterSchema }, ({ actor, query }) =>
    listSkills(actor, query),
);

export const POST = route({ roles: ["SCHOOL"], body: skillCreateSchema, status: 201 }, ({ actor, body }) =>
    createSkill(actor, body),
);
