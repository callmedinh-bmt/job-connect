import { route } from "@/lib/api";
import { getActor } from "@/lib/session";
import { challengeDraftSchema } from "@/modules/challenge/dto";
import { getChallengeDetail } from "@/modules/challenge/queries";
import { updateChallenge } from "@/modules/challenge/service";

export const GET = route(
    { public: true, limit: { bucket: "pub:challenge:detail", max: 120, windowSeconds: 60 } },
    async ({ params, requestId }) => {
        const actor = await getActor(requestId);
        return getChallengeDetail(actor, params.id!);
    },
);

export const PATCH = route(
    { roles: ["COMPANY"], body: challengeDraftSchema },
    async ({ actor, params, body }) => {
        await updateChallenge(actor, params.id!, body);
        return { updated: true };
    },
);
