import { route } from "@/lib/api";
import { cvUpdateSchema } from "@/modules/student/dto";
import { deleteCv, updateCv } from "@/modules/student/service";

export const PATCH = route(
    { roles: ["STUDENT"], body: cvUpdateSchema },
    async ({ actor, params, body }) => updateCv(actor, params.id ?? "", body),
);

export const DELETE = route(
    { roles: ["STUDENT"] },
    async ({ actor, params }) => deleteCv(actor, params.id ?? ""),
);
