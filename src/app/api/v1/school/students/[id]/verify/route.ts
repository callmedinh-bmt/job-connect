import { route } from "@/lib/api";
import { verifyStudent } from "@/modules/school/service";

export const POST = route({ roles: ["SCHOOL"] }, ({ actor, params }) =>
    verifyStudent(actor, params.id ?? ""),
);
