import { route } from "@/lib/api";
import { toggleAiSchema } from "@/modules/school/dto";
import { setAiMatchingEnabled } from "@/modules/school/service";

export const PATCH = route({ roles: ["SCHOOL"], body: toggleAiSchema }, ({ actor, body }) =>
    setAiMatchingEnabled(actor, body.enabled),
);
