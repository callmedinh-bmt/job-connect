import { route } from "@/lib/api";
import { getExport } from "@/modules/report/exports-service";

export const GET = route(
    {
        roles: ["COMPANY", "SCHOOL"],
    },
    async ({ actor, params }) => getExport(actor, params.id!),
);
