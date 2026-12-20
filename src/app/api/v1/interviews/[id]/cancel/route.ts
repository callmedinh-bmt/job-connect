import { route } from "@/lib/api";
import { cancelInterviewSchema } from "@/modules/interview/dto";
import { cancelInterview } from "@/modules/interview/service";

export const POST = route(
    { roles: ["COMPANY"], body: cancelInterviewSchema },
    ({ actor, params, body }) => cancelInterview(actor, params.id!, body.reason),
);
