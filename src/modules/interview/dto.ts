import { z } from "zod";
import { INTERVIEW_STATUS } from "../common/enums";

export const proposeInterviewSchema = z.object({
    scheduledAt: z.coerce.date({ error: "Thời gian phỏng vấn không hợp lệ" }),
    durationMinutes: z.coerce.number().int().min(5, "Thời lượng tối thiểu 5 phút").max(480, "Thời lượng tối đa 480 phút").default(30),
    location: z.string().trim().min(1, "Vui lòng nhập địa điểm hoặc liên kết phỏng vấn").max(500),
});
export type ProposeInterviewInput = z.input<typeof proposeInterviewSchema>;

export const createInterviewBodySchema = proposeInterviewSchema.extend({
    applicationId: z.string().uuid("Mã đơn ứng tuyển không hợp lệ"),
});

export const respondInterviewSchema = z.object({
    action: z.enum(["CONFIRM", "REQUEST_RESCHEDULE"]),
    note: z.string().trim().max(1000).optional(),
});
export type RespondInterviewAction = z.infer<typeof respondInterviewSchema>["action"];

export const rescheduleInterviewSchema = z.object({
    scheduledAt: z.coerce.date({ error: "Thời gian phỏng vấn mới không hợp lệ" }),
    durationMinutes: z.coerce.number().int().min(5).max(480).optional(),
    location: z.string().trim().min(1).max(500).optional(),
});
export type RescheduleInterviewInput = z.input<typeof rescheduleInterviewSchema> | Date | string;

export const cancelInterviewSchema = z.object({
    reason: z.string().trim().max(1000).optional(),
});

export const listInterviewsQuerySchema = z.object({
    challengeId: z.string().uuid().optional(),
    status: z.enum(INTERVIEW_STATUS).optional(),
    upcomingOnly: z.preprocess((v) => (v === "false" ? false : v === "true" ? true : v), z.boolean()).default(true),
});
export type ListInterviewsQuery = z.infer<typeof listInterviewsQuerySchema>;
