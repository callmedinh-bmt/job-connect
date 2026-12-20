import { route } from "@/lib/api";
import { createInterviewBodySchema, listInterviewsQuerySchema } from "@/modules/interview/dto";
import { listInterviewsForCompany, listInterviewsForStudent, proposeInterview } from "@/modules/interview/service";

export const GET = route(
    { roles: ["STUDENT", "COMPANY"], query: listInterviewsQuerySchema },
    async ({ actor, query }): Promise<unknown> =>
        actor.role === "STUDENT"
            ? listInterviewsForStudent(actor, { upcomingOnly: query.upcomingOnly, status: query.status })
            : listInterviewsForCompany(actor, { challengeId: query.challengeId, upcomingOnly: query.upcomingOnly, status: query.status }),
);

export const POST = route(
    { roles: ["COMPANY"], body: createInterviewBodySchema, status: 201 },
    ({ actor, body }) => {
        const { applicationId, ...input } = body;
        return proposeInterview(actor, applicationId, input);
    },
);
