import { route } from "@/lib/api";
import { studentDashboard } from "@/modules/report/dashboards";

export const GET = route(
    { roles: ["STUDENT"] },
    ({ actor }) => studentDashboard(actor),
);
