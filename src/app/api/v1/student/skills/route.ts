import { route } from "@/lib/api";
import { upsertSkillSchema } from "@/modules/student/dto";
import { listSkills, upsertSkill } from "@/modules/student/service";

export const GET = route(
    { roles: ["STUDENT"] },
    async ({ actor }) => listSkills(actor),
);

export const POST = route(
    { roles: ["STUDENT"], body: upsertSkillSchema, status: 201 },
    async ({ actor, body }) => upsertSkill(actor, body),
);
