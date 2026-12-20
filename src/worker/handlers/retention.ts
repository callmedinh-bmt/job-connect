import { moduleLogger } from "@/lib/logger";
import type { JobMap } from "@/lib/queue/jobs";
import { purgeExpired } from "@/modules/application/service";

const log = moduleLogger("worker:retention");

/** Xử lý job xóa dữ liệu hết hạn lưu "retention.purge" (quy tắc 16). */
export async function handleRetentionPurge(
    data: JobMap["retention.purge"] = {},
    now?: Date,
): Promise<{ purged: number }> {
    log.info({ applicationId: data.applicationId ?? null }, "retention purge start");
    const result = await purgeExpired(now ? { now } : undefined);
    log.info({ purged: result.purged }, "retention purge done");
    return result;
}
