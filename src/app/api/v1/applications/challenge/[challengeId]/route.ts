import { route } from "@/lib/api";
import { applicantFilterSchema } from "@/modules/application/dto";
import { listApplicants } from "@/modules/application/queries";

function parseApplicantQuery(req: Request) {
    const sp = new URL(req.url).searchParams;
    const raw: Record<string, unknown> = Object.fromEntries(sp);
    const skillParams = sp.getAll("skillIds").flatMap((v) => v.split(",")).map((v) => v.trim()).filter(Boolean);
    if (skillParams.length > 0) raw.skillIds = skillParams;
    else delete raw.skillIds;
    return applicantFilterSchema.parse(raw);
}

export const GET = route(
    { roles: ["COMPANY"] },
    ({ actor, params, req }) => listApplicants(actor, params.challengeId!, parseApplicantQuery(req)),
);
