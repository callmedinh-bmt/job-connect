import { route } from "@/lib/api";
import { appealFilterSchema } from "@/modules/school/dto";
import { listAppeals } from "@/modules/school/service";

export const GET = route({ roles: ["SCHOOL"], query: appealFilterSchema }, ({ actor, query }) =>
    listAppeals(actor, query),
);
