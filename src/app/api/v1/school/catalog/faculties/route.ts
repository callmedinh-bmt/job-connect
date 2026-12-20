import { z } from "zod";
import { route } from "@/lib/api";
import { facultyCreateSchema } from "@/modules/school/dto";
import { createFaculty, listFaculties } from "@/modules/school/service";

const querySchema = z.object({ schoolId: z.string().uuid().optional() });

export const GET = route({ roles: ["SCHOOL"], query: querySchema }, ({ actor, query }) =>
    listFaculties(actor, query.schoolId),
);

export const POST = route({ roles: ["SCHOOL"], body: facultyCreateSchema, status: 201 }, ({ actor, body }) =>
    createFaculty(actor, body),
);
