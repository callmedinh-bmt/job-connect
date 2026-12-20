import { route } from "@/lib/api";
import { schoolDashboard } from "@/modules/report/dashboards";

export const GET = route(
    { roles: ["SCHOOL"] },
    ({ actor }) => schoolDashboard(actor),
);
