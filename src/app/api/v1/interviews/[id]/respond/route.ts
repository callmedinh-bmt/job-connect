import { route } from "@/lib/api";
import { respondInterviewSchema } from "@/modules/interview/dto";
import { respondInterview } from "@/modules/interview/service";

export const POST = route(
    { roles: ["STUDENT"], body: respondInterviewSchema },
    ({ actor, params, body }) => respondInterview(actor, params.id!, body.action, body.note),
);
