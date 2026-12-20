import { moduleLogger } from "@/lib/logger";
import { sendMailNow } from "@/lib/mailer";
import type { JobMap } from "@/lib/queue/jobs";

const log = moduleLogger("worker:mail");

/** Xử lý job gửi email "mail.send". */
export async function handleMailSend(data: JobMap["mail.send"]): Promise<void> {
    log.info({ subject: data.subject }, "sending email");
    await sendMailNow(data);
    log.info({ subject: data.subject }, "email sent");
}
