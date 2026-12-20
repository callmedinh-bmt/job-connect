import { route } from "@/lib/api";
import { getAccountSettings } from "@/modules/identity/service";
import { studentSettingsSchema } from "@/modules/student/dto";
import { updateSettings } from "@/modules/student/service";

export const GET = route(
    { roles: ["STUDENT"] },
    async ({ actor }) => getAccountSettings(actor),
);

export const PATCH = route(
    { roles: ["STUDENT"], body: studentSettingsSchema },
    async ({ actor, body }) => updateSettings(actor, body),
);
