import { route } from "@/lib/api";
import { bookmarksQuerySchema } from "@/modules/report/dto";
import { listBookmarks } from "@/modules/report/queries";

export const GET = route(
    { query: bookmarksQuerySchema },
    ({ actor, query }) => listBookmarks(actor, query),
);
