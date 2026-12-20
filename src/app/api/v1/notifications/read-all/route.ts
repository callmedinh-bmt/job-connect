import { route } from "@/lib/api";
import { markAllRead } from "@/modules/notification/service";

export const POST = route(
    {},
    async ({ actor }) => {
        const updated = await markAllRead(actor.id);
        return { updated };
    },
);
