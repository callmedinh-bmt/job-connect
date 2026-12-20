import { route } from "@/lib/api";
import { createAlgorithmVersionSchema } from "@/modules/school/dto";
import { createAlgorithmVersion, listAlgorithmVersions } from "@/modules/school/service";

export const GET = route({ roles: ["SCHOOL"] }, ({ actor }) => listAlgorithmVersions(actor));

export const POST = route({ roles: ["SCHOOL"], body: createAlgorithmVersionSchema, status: 201 }, ({ actor, body }) =>
    createAlgorithmVersion(actor, body),
);
