import { z } from "zod";

export const applySchema = z.object({
    motivation: z.string().trim().max(2000).default(""),
    cvId: z.string().uuid().nullable().default(null),
    consents: z.object({
        dataProcessing: z.literal(true, { error: "Bạn cần đồng ý xử lý dữ liệu để ứng tuyển" }),
        ipTerms: z.literal(true, { error: "Bạn cần đồng ý điều khoản sở hữu bài làm" }),
        /** Ô riêng, mặc định không chọn: cho phép doanh nghiệp giữ hồ sơ (quy tắc 16). */
        retainProfile: z.boolean().default(false),
        termsVersion: z.string().min(1),
    }),
});
export type ApplyInput = z.infer<typeof applySchema>;

export const applicantFilterSchema = z.object({
    q: z.string().trim().optional(),
    status: z.string().optional(),
    skillIds: z.array(z.string().uuid()).optional(),
    majorId: z.string().uuid().optional(),
    minGpa: z.coerce.number().optional(),
    fitMin: z.coerce.number().int().min(0).max(100).optional(),
    fitMax: z.coerce.number().int().min(0).max(100).optional(),
    potentialMin: z.coerce.number().int().min(0).max(100).optional(),
    workScoreMin: z.coerce.number().min(0).max(10).optional(),
    requiredMet: z.coerce.boolean().optional(),
    hasEvidence: z.coerce.boolean().optional(),
    hasPrevious: z.coerce.boolean().optional(),
    /** Mặc định sắp theo thời gian nộp đơn; chỉ sắp theo AI khi người dùng chủ động chọn. */
    sort: z.enum(["applied", "fit", "potential", "workScore", "gpa"]).default("applied"),
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type ApplicantFilter = z.infer<typeof applicantFilterSchema>;

export const submissionSchema = z.object({
    repoUrl: z.string().url().startsWith("https://", "Chỉ nhận liên kết https").nullable().optional(),
    demoUrl: z.string().url().startsWith("https://", "Chỉ nhận liên kết https").nullable().optional(),
    videoUrl: z.string().url().startsWith("https://", "Chỉ nhận liên kết https").nullable().optional(),
    notes: z.string().trim().max(5000).default(""),
    files: z.array(z.object({
        fileKey: z.string().min(1), fileName: z.string().min(1).max(255), mime: z.string().min(1), size: z.number().int().positive().max(20 * 1024 * 1024),
        kind: z.enum(["REPORT", "SOURCE", "OTHER"]).default("REPORT"),
    })).max(10).default([]),
});
export type SubmissionInput = z.infer<typeof submissionSchema>;
