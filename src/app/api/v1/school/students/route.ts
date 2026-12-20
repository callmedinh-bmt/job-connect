import { route } from "@/lib/api";
import { studentFilterSchema } from "@/modules/school/dto";
import { listStudents } from "@/modules/school/service";

export const GET = route({ roles: ["SCHOOL"], query: studentFilterSchema }, ({ actor, query }) =>
    listStudents(actor, query),
);
