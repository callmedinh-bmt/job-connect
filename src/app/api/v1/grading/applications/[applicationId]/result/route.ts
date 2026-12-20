import { route } from "@/lib/api";
import { getStudentResult } from "@/modules/grading/service";

export const GET = route(
    { roles: ["STUDENT"] },
    ({ actor, params }) => getStudentResult(actor, params.applicationId!),
);
