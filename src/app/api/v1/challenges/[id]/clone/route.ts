import { route } from "@/lib/api";
import { cloneChallenge } from "@/modules/challenge/service";

export const POST = route(
    { roles: ["COMPANY"], status: 201 },
    ({ actor, params }) => cloneChallenge(actor, params.id!),
);
