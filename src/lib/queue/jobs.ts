/** Tên và payload của mọi job BullMQ. Dùng chung cho producer (web) và consumer (worker). */
export const QUEUE_NAME = "jobconnect";

export type JobMap = {
    "mail.send": { to: string; subject: string; html: string; text: string };
    "scheduler.tick": Record<string, never>;
    "embed.profile": { studentId: string };
    "embed.challenge": { challengeId: string };
    "match.compute": { challengeId: string; studentId: string; applicationId?: string; snapshot?: boolean };
    "match.recompute-challenge": { challengeId: string };
    "export.excel": { exportId: string };
    "retention.purge": { applicationId?: string };
};
export type JobName = keyof JobMap;

export const RETRY = { attempts: 5, backoff: { type: "exponential" as const, delay: 5000 } };
