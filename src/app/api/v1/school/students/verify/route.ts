import { route } from "@/lib/api";
import { verifyStudentsSchema } from "@/modules/school/dto";
import { verifyStudents } from "@/modules/school/service";

export const POST = route({ roles: ["SCHOOL"], body: verifyStudentsSchema }, ({ actor, body }) =>
    verifyStudents(actor, body.studentIds),
);
