import { moduleLogger } from "@/lib/logger";
import { purgeExpired } from "@/modules/application/service";
import { runScheduledTransitions } from "@/modules/challenge/service";
import { alertOverdueResults } from "../overdue";
import { sendDeadlineReminders } from "../reminders";

const log = moduleLogger("worker:scheduler");

export interface SchedulerTickResult {
    transitions: Awaited<ReturnType<typeof runScheduledTransitions>>;
    reminders: Awaited<ReturnType<typeof sendDeadlineReminders>>;
    overdue: Awaited<ReturnType<typeof alertOverdueResults>>;
    retention: Awaited<ReturnType<typeof purgeExpired>>;
}

/**
 * Job định kỳ "scheduler.tick" (idempotent):
 * 1. Chuyển trạng thái bài toán theo mốc thời gian (và đánh dấu FORFEITED).
 * 2. Nhắc hạn nộp bài trước 72h và 24h cho sinh viên SHORTLISTED chưa nộp.
 * 3. Cảnh báo trễ công bố kết quả cho doanh nghiệp và nhà trường.
 * 4. Xóa bản sao hồ sơ/CV đã hết hạn lưu theo quy tắc 16.
 */
export async function handleSchedulerTick(now: Date = new Date()): Promise<SchedulerTickResult> {
    log.info({ now: now.toISOString() }, "scheduler tick start");
    const transitions = await runScheduledTransitions({ now });
    const reminders = await sendDeadlineReminders(now);
    const overdue = await alertOverdueResults(now);
    const retention = await purgeExpired({ now });

    log.info({ transitions, reminders, overdue, retention }, "scheduler tick done");
    return { transitions, reminders, overdue, retention };
}
