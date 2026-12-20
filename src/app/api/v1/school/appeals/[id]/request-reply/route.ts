import { route } from "@/lib/api";
import { requestAppealReply } from "@/modules/school/appeal-reminder";

export const POST = route({ roles: ["SCHOOL"] }, ({ actor, params }) => requestAppealReply(actor, params.id ?? ""));
