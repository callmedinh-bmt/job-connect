import { route } from "@/lib/api";
import { rescheduleInterviewSchema } from "@/modules/interview/dto";
import { reschedule } from "@/modules/interview/service";

export const PATCH = route(
    { roles: ["COMPANY"], body: rescheduleInterviewSchema },
    ({ actor, params, body }) => reschedule(actor, params.id!, body),
);
