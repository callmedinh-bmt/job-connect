import { route } from "@/lib/api";
import { companyFilterSchema } from "@/modules/school/dto";
import { listCompanies } from "@/modules/school/service";

export const GET = route({ roles: ["SCHOOL"], query: companyFilterSchema }, ({ actor, query }) =>
    listCompanies(actor, query),
);
