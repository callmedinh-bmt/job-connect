import { route } from "@/lib/api";
import { getActor } from "@/lib/session";
import { challengeDraftSchema, publicFilterSchema } from "@/modules/challenge/dto";
import { listPublicChallenges } from "@/modules/challenge/queries";
import { createChallenge } from "@/modules/challenge/service";

function parsePublicQuery(req: Request) {
    const sp = new URL(req.url).searchParams;
    const raw: Record<string, unknown> = Object.fromEntries(sp);
    const skillParams = sp.getAll("skillIds").flatMap((v) => v.split(",")).map((v) => v.trim()).filter(Boolean);
    if (skillParams.length > 0) raw.skillIds = skillParams;
    else delete raw.skillIds;
    return publicFilterSchema.parse(raw);
}

export const GET = route(
    { public: true, limit: { bucket: "pub:challenges", max: 120, windowSeconds: 60 } },
    async ({ req, requestId }) => {
        const actor = await getActor(requestId);
        return listPublicChallenges(parsePublicQuery(req), actor);
    },
);

export const POST = route(
    { roles: ["COMPANY"], body: challengeDraftSchema, status: 201 },
    ({ actor, body }) => createChallenge(actor, body),
);
