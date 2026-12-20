import { z } from "zod";

export const recommendationsQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(50).default(10),
});
export type RecommendationsQuery = z.infer<typeof recommendationsQuerySchema>;

export const explainQuerySchema = z.object({
    challengeId: z.string().uuid("Mã bài toán không hợp lệ"),
    studentId: z.string().uuid("Mã sinh viên không hợp lệ").optional(),
});
export type ExplainQuery = z.infer<typeof explainQuerySchema>;

export const feedbackBodySchema = z.object({
    challengeId: z.string().uuid("Mã bài toán không hợp lệ"),
    studentId: z.string().uuid("Mã sinh viên không hợp lệ").optional(),
    message: z
        .string()
        .trim()
        .min(10, "Nội dung phản hồi phải có ít nhất 10 ký tự")
        .max(2000, "Nội dung phản hồi tối đa 2000 ký tự"),
});
export type FeedbackBody = z.infer<typeof feedbackBodySchema>;

export const distributionQuerySchema = z.object({
    challengeId: z.string().uuid("Mã bài toán không hợp lệ"),
});
export type DistributionQuery = z.infer<typeof distributionQuerySchema>;
