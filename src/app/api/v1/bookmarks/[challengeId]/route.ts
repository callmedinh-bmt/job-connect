import { route } from "@/lib/api";
import { toggleBookmark } from "@/modules/challenge/service";

export const POST = route(
    {},
    ({ actor, params }) => toggleBookmark(actor, params.challengeId!),
);
