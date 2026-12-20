import { route } from "@/lib/api";
import { updateSettingSchema } from "@/modules/school/dto";
import { getSettings, updateSetting } from "@/modules/school/service";

export const GET = route({ roles: ["SCHOOL"] }, ({ actor }) => getSettings(actor));

export const PATCH = route({ roles: ["SCHOOL"], body: updateSettingSchema }, ({ actor, body }) =>
    updateSetting(actor, body.key, body.value),
);
