import { route } from "@/lib/api";
import { listSubmissionVersions } from "@/modules/submission/service";

export const GET = route(
    { roles: ["STUDENT", "COMPANY", "SCHOOL"] },
    ({ actor, params }) => listSubmissionVersions(actor, params.applicationId!),
);
