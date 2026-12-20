import { z } from "zod";
import { route } from "@/lib/api";
import { NOTIFICATION_TYPE } from "@/modules/common/enums";
import { getPreferences, setPreference } from "@/modules/notification/service";

const preferenceSchema = z.object({
    type: z.enum(NOTIFICATION_TYPE),
    email: z.boolean(),
    inApp: z.boolean(),
});

export const GET = route(
    {},
    ({ actor }) => getPreferences(actor.id),
);

export const PUT = route(
    { body: preferenceSchema },
    async ({ actor, body }) => {
        await setPreference(actor.id, body.type, { email: body.email, inApp: body.inApp });
        return { updated: true };
    },
);
