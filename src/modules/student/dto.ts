import { z } from "zod";
import { PROJECT_KIND } from "../common/enums";

const httpsUrl = z
    .string()
    .trim()
    .url("Liên kết không hợp lệ")
    .startsWith("https://", "Chỉ nhận liên kết bắt đầu bằng https://")
    .max(500);

const isoDate = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày phải có định dạng YYYY-MM-DD");

export const updateProfileSchema = z
    .object({
        name: z.string().trim().min(2, "Họ tên tối thiểu 2 ký tự").max(120).optional(),
        schoolId: z.string().uuid().nullable().optional(),
        facultyId: z.string().uuid().nullable().optional(),
        majorId: z.string().uuid().nullable().optional(),
        studentCode: z.string().trim().min(2).max(40).nullable().optional(),
        yearOfStudy: z.number().int().min(1).max(8).nullable().optional(),
        gpa: z.coerce.number().min(0, "GPA từ 0 đến 4").max(4, "GPA từ 0 đến 4").nullable().optional(),
        phone: z.string().trim().min(6).max(30).nullable().optional(),
        headline: z.string().trim().max(200).optional(),
        bio: z.string().trim().max(3000).optional(),
        goal: z.string().trim().max(2000).optional(),
        hoursPerWeek: z.number().int().min(0).max(80).nullable().optional(),
        preferredLocation: z.string().trim().max(160).nullable().optional(),
        openToRemote: z.boolean().optional(),
        githubUrl: httpsUrl.nullable().optional(),
        linkedinUrl: httpsUrl.nullable().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, { message: "Cần ít nhất một trường để cập nhật" });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const upsertSkillSchema = z.object({
    skillId: z.string().uuid("Mã kỹ năng không hợp lệ"),
    level: z.number().int().min(1, "Mức độ từ 1 đến 5").max(5, "Mức độ từ 1 đến 5"),
    evidenceUrl: httpsUrl.nullable().optional(),
});

export type UpsertSkillInput = z.infer<typeof upsertSkillSchema>;

export const updateSkillSchema = z
    .object({
        level: z.number().int().min(1).max(5).optional(),
        evidenceUrl: httpsUrl.nullable().optional(),
    })
    .refine((d) => d.level !== undefined || d.evidenceUrl !== undefined, {
        message: "Cần ít nhất một trường để cập nhật",
    });

export type UpdateSkillInput = z.infer<typeof updateSkillSchema>;

export const projectCreateSchema = z.object({
    kind: z.enum(PROJECT_KIND).default("PROJECT"),
    title: z.string().trim().min(2, "Tiêu đề tối thiểu 2 ký tự").max(160),
    description: z.string().trim().max(3000).default(""),
    url: httpsUrl.nullable().optional(),
    issuer: z.string().trim().max(160).nullable().optional(),
    skillIds: z.array(z.string().uuid()).max(30).default([]),
    startedAt: isoDate.nullable().optional(),
    endedAt: isoDate.nullable().optional(),
});

export type ProjectCreateInput = z.infer<typeof projectCreateSchema>;

export const projectUpdateSchema = projectCreateSchema.partial().refine(
    (d) => Object.keys(d).length > 0,
    { message: "Cần ít nhất một trường để cập nhật" },
);

export type ProjectUpdateInput = z.infer<typeof projectUpdateSchema>;

export const cvUpdateSchema = z
    .object({
        label: z.string().trim().min(1, "Nhãn CV không được trống").max(120).optional(),
        isDefault: z.boolean().optional(),
    })
    .refine((d) => d.label !== undefined || d.isDefault !== undefined, {
        message: "Cần ít nhất một trường để cập nhật",
    });

export type CvUpdateInput = z.infer<typeof cvUpdateSchema>;

export const studentSettingsSchema = z
    .object({
        shareResultsEnabled: z.boolean().optional(),
        aiScoreVisible: z.boolean().optional(),
        termsVersion: z.string().trim().min(1).max(40).optional(),
    })
    .refine((d) => d.shareResultsEnabled !== undefined || d.aiScoreVisible !== undefined, {
        message: "Cần ít nhất một tùy chọn để cập nhật",
    });

export type StudentSettingsInput = z.infer<typeof studentSettingsSchema>;
