import { route } from "@/lib/api";
import { markDone } from "@/modules/interview/service";

export const POST = route(
    { roles: ["COMPANY"] },
    ({ actor, params }) => markDone(actor, params.id!),
);
