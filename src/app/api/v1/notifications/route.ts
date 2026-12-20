import { z } from "zod";
import { route } from "@/lib/api";
import { listNotifications, unreadCount } from "@/modules/notification/service";

const querySchema = z.object({
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    unreadOnly: z.preprocess((v) => (v === "true" ? true : v === "false" ? false : v), z.boolean()).default(false),
});

export const GET = route(
    { query: querySchema },
    async ({ actor, query }) => {
        const [page, unread] = await Promise.all([
            listNotifications(actor.id, query),
            unreadCount(actor.id),
        ]);
        return { ...page, unreadCount: unread };
    },
);
