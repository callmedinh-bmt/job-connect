import { z } from "zod";
import { route } from "@/lib/api";
import { majorCreateSchema } from "@/modules/school/dto";
import { createMajor, listMajors } from "@/modules/school/service";

const querySchema = z.object({ facultyId: z.string().uuid().optional() });

export const GET = route({ roles: ["SCHOOL"], query: querySchema }, ({ actor, query }) =>
    listMajors(actor, query.facultyId),
);

export const POST = route({ roles: ["SCHOOL"], body: majorCreateSchema, status: 201 }, ({ actor, body }) =>
    createMajor(actor, body),
);
