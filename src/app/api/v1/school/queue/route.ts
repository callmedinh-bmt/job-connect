import { route } from "@/lib/api";
import { getQueueStatus } from "@/modules/school/service";

export const GET = route({ roles: ["SCHOOL"] }, ({ actor }) => getQueueStatus(actor));
