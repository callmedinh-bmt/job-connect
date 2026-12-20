import { route } from "@/lib/api";
import { getApplicationDetail } from "@/modules/application/queries";

export const GET = route(
    { roles: ["STUDENT", "COMPANY", "SCHOOL"] },
    ({ actor, params }) => getApplicationDetail(actor, params.id!),
);
