import { route } from "@/lib/api";
import { facultyUpdateSchema } from "@/modules/school/dto";
import { deleteFaculty, updateFaculty } from "@/modules/school/service";

export const PATCH = route({ roles: ["SCHOOL"], body: facultyUpdateSchema }, async ({ actor, params, body }) => {
    await updateFaculty(actor, params.id ?? "", body);
    return { updated: true };
});

export const DELETE = route({ roles: ["SCHOOL"] }, async ({ actor, params }) => {
    await deleteFaculty(actor, params.id ?? "");
    return { deleted: true };
});
