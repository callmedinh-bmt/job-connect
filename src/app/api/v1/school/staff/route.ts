import { route } from "@/lib/api";
import { createStaffSchema, staffFilterSchema } from "@/modules/school/dto";
import { createStaffAccount, listStaff } from "@/modules/school/service";

export const GET = route({ roles: ["SCHOOL"], query: staffFilterSchema }, ({ actor, query }) =>
    listStaff(actor, query),
);

export const POST = route({ roles: ["SCHOOL"], body: createStaffSchema, status: 201 }, ({ actor, body }) =>
    createStaffAccount(actor, body),
);
