import { route } from "@/lib/api";
import { finishAssignment } from "@/modules/grading/service";

export const POST = route(
    { roles: ["COMPANY"] },
    async ({ actor, params }) => {
        await finishAssignment(actor, params.applicationId!);
        return { finished: true };
    },
);
