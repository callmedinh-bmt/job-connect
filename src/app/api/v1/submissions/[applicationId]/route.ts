import { route } from "@/lib/api";
import { submissionSchema } from "@/modules/application/dto";
import { submitWork } from "@/modules/submission/service";

export const POST = route(
    { roles: ["STUDENT"], body: submissionSchema, status: 201 },
    ({ actor, params, body }) => submitWork(actor, params.applicationId!, body),
);
