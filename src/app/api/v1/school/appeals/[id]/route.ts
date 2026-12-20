import { route } from "@/lib/api";
import { getAppealDetail } from "@/modules/school/service";

export const GET = route({ roles: ["SCHOOL"] }, ({ actor, params }) =>
    getAppealDetail(actor, params.id ?? ""),
);
