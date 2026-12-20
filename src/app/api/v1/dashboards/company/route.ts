import { route } from "@/lib/api";
import { companyDashboard } from "@/modules/report/dashboards";

export const GET = route(
    { roles: ["COMPANY"] },
    ({ actor }) => companyDashboard(actor),
);
