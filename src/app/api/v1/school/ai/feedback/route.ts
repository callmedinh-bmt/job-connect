import { route } from "@/lib/api";
import { matchFeedbackFilterSchema } from "@/modules/school/dto";
import { listMatchFeedback } from "@/modules/school/service";

export const GET = route({ roles: ["SCHOOL"], query: matchFeedbackFilterSchema }, ({ actor, query }) =>
    listMatchFeedback(actor, query),
);
