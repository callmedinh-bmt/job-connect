import { route } from "@/lib/api";
import { markRead } from "@/modules/notification/service";

export const POST = route(
    {},
    async ({ actor, params }) => {
        await markRead(actor.id, params.id!);
        return { read: true };
    },
);
