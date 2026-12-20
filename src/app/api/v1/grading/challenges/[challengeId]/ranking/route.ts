import { route } from "@/lib/api";
import { getRanking } from "@/modules/grading/service";

export const GET = route(
    { roles: ["COMPANY", "SCHOOL"] },
    ({ actor, params }) => getRanking(actor, params.challengeId!),
);
