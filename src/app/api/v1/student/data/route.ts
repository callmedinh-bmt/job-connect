import { route } from "@/lib/api";
import { deleteMyData, exportMyData } from "@/modules/identity/service";

export const GET = route(
    { roles: ["STUDENT"] },
    async ({ actor }) => exportMyData(actor),
);

export const DELETE = route(
    { roles: ["STUDENT"] },
    async ({ actor }) => deleteMyData(actor),
);
