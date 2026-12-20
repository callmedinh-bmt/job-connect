import { route } from "@/lib/api";
import { projectUpdateSchema } from "@/modules/student/dto";
import { deleteProject, updateProject } from "@/modules/student/service";

export const PATCH = route(
    { roles: ["STUDENT"], body: projectUpdateSchema },
    async ({ actor, params, body }) => updateProject(actor, params.id ?? "", body),
);

export const DELETE = route(
    { roles: ["STUDENT"] },
    async ({ actor, params }) => deleteProject(actor, params.id ?? ""),
);
