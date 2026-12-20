import { route } from "@/lib/api";
import { getCompanyDetail } from "@/modules/school/service";

export const GET = route({ roles: ["SCHOOL"] }, ({ actor, params }) => getCompanyDetail(actor, params.id ?? ""));
