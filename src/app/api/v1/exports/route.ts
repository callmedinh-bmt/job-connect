import { route } from "@/lib/api";
import { createExport, createExportSchema } from "@/modules/report/exports-service";

export const POST = route(
    {
        roles: ["COMPANY", "SCHOOL"],
        body: createExportSchema,
        limit: { bucket: "exports", max: 10, windowSeconds: 60 },
        status: 201,
    },
    async ({ actor, body }) => createExport(actor, body.kind, body.params),
);
