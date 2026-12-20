import { route } from "@/lib/api";
import { submitForReview } from "@/modules/challenge/service";

export const POST = route(
    { roles: ["COMPANY"] },
    async ({ actor, params }) => {
        await submitForReview(actor, params.id!);
        return { submitted: true };
    },
);
