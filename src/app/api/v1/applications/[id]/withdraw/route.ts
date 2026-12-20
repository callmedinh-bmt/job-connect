import { route } from "@/lib/api";
import { withdraw } from "@/modules/application/service";

export const POST = route(
    { roles: ["STUDENT"] },
    async ({ actor, params }) => {
        await withdraw(actor, params.id!);
        return { withdrawn: true };
    },
);
