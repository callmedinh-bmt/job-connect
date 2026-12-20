import { route } from "@/lib/api";
import { reviewFeedbackSchema } from "@/modules/school/dto";
import { markMatchFeedbackReviewed } from "@/modules/school/service";

export const POST = route({ roles: ["SCHOOL"], body: reviewFeedbackSchema }, async ({ actor, params, body }) => {
    await markMatchFeedbackReviewed(actor, params.id ?? "", body.note);
    return { reviewed: true };
});
