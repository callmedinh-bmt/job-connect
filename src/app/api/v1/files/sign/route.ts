import { z } from "zod";
import { route } from "@/lib/api";
import { getActor } from "@/lib/session";
import { getDownloadUrl } from "@/modules/files/service";

const signQuerySchema = z.object({
    kind: z.enum(["cv", "challenge-attachment", "attachment", "submission", "license"]),
    id: z.string().min(1, "Thiếu mã tài nguyên"),
});

export const GET = route(
    { public: true, query: signQuerySchema },
    async ({ query, requestId }) => {
        const actor = await getActor(requestId);
        return getDownloadUrl(actor, query.kind, query.id);
    },
);
