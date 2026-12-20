import { route } from "@/lib/api";
import { projectCreateSchema } from "@/modules/student/dto";
import { createProject, listProjects } from "@/modules/student/service";

export const GET = route(
    { roles: ["STUDENT"] },
    async ({ actor }) => listProjects(actor),
);

export const POST = route(
    { roles: ["STUDENT"], body: projectCreateSchema, status: 201 },
    async ({ actor, body }) => createProject(actor, body),
);
