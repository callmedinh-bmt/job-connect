import { z } from "zod";
import { APPEAL_STATUS, COMPANY_STATUS, FEEDBACK_STATUS, REPORT_STATUS, USER_STATUS } from "@/modules/common/enums";
import { SETTING_DEFAULTS, type SettingKey } from "@/modules/common/settings";

const paginationSchema = z.object({
    cursor: z.string().trim().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
});

const optionalBool = z.preprocess(
    (v) => (v === "true" ? true : v === "false" ? false : v),
    z.boolean(),
);

export const companyFilterSchema = paginationSchema.extend({
    status: z.enum(COMPANY_STATUS).optional(),
    q: z.string().trim().max(120).optional(),
});
export type CompanyFilter = z.infer<typeof companyFilterSchema>;

export const verifyCompanySchema = z.object({
    note: z.string().trim().max(1000).optional(),
});

export const reasonRequiredSchema = z.object({
    reason: z.string().trim().min(1, "Bắt buộc nhập lý do").max(1000),
});

export const studentFilterSchema = paginationSchema.extend({
    facultyId: z.string().uuid().optional(),
    majorId: z.string().uuid().optional(),
    verified: optionalBool.optional(),
    status: z.enum(USER_STATUS).optional(),
    q: z.string().trim().max(120).optional(),
});
export type StudentFilter = z.infer<typeof studentFilterSchema>;

export const verifyStudentsSchema = z.object({
    studentIds: z.array(z.string().uuid("Mã sinh viên không hợp lệ")).min(1, "Cần chọn ít nhất một sinh viên").max(200),
});

export const userLockSchema = z.object({
    reason: z.string().trim().max(500).optional(),
});

export const facultyCreateSchema = z.object({
    schoolId: z.string().uuid().optional(),
    name: z.string().trim().min(2, "Tên khoa tối thiểu 2 ký tự").max(160),
    code: z.string().trim().min(1, "Mã khoa không được trống").max(40),
});
export type FacultyCreateInput = z.infer<typeof facultyCreateSchema>;

export const facultyUpdateSchema = z
    .object({
        name: z.string().trim().min(2, "Tên khoa tối thiểu 2 ký tự").max(160).optional(),
        code: z.string().trim().min(1, "Mã khoa không được trống").max(40).optional(),
    })
    .refine((d) => d.name !== undefined || d.code !== undefined, { message: "Cần ít nhất một trường để cập nhật" });
export type FacultyUpdateInput = z.infer<typeof facultyUpdateSchema>;

export const majorCreateSchema = z.object({
    facultyId: z.string().uuid("Mã khoa không hợp lệ"),
    name: z.string().trim().min(2, "Tên ngành tối thiểu 2 ký tự").max(160),
    code: z.string().trim().min(1, "Mã ngành không được trống").max(40),
});
export type MajorCreateInput = z.infer<typeof majorCreateSchema>;

export const majorUpdateSchema = z
    .object({
        facultyId: z.string().uuid("Mã khoa không hợp lệ").optional(),
        name: z.string().trim().min(2, "Tên ngành tối thiểu 2 ký tự").max(160).optional(),
        code: z.string().trim().min(1, "Mã ngành không được trống").max(40).optional(),
    })
    .refine((d) => d.facultyId !== undefined || d.name !== undefined || d.code !== undefined, {
        message: "Cần ít nhất một trường để cập nhật",
    });
export type MajorUpdateInput = z.infer<typeof majorUpdateSchema>;

export const skillFilterSchema = paginationSchema.extend({
    q: z.string().trim().max(120).optional(),
    category: z.string().trim().max(80).optional(),
});
export type SkillFilter = z.infer<typeof skillFilterSchema>;

export const skillCreateSchema = z.object({
    name: z.string().trim().min(1, "Tên kỹ năng không được trống").max(120),
    slug: z.string().trim().min(1).max(120).optional(),
    category: z.string().trim().min(1).max(80).default("Khác"),
});
export type SkillCreateInput = z.infer<typeof skillCreateSchema>;

export const skillUpdateSchema = z
    .object({
        name: z.string().trim().min(1, "Tên kỹ năng không được trống").max(120).optional(),
        slug: z.string().trim().min(1).max(120).optional(),
        category: z.string().trim().min(1).max(80).optional(),
    })
    .refine((d) => d.name !== undefined || d.slug !== undefined || d.category !== undefined, {
        message: "Cần ít nhất một trường để cập nhật",
    });
export type SkillUpdateInput = z.infer<typeof skillUpdateSchema>;

export const matchWeightsSchema = z
    .object({
        required: z.number().int().min(0).max(100),
        content: z.number().int().min(0).max(100),
        preferred: z.number().int().min(0).max(100),
        conditions: z.number().int().min(0).max(100),
    })
    .refine((w) => w.required + w.content + w.preferred + w.conditions === 100, {
        message: "Tổng trọng số phải đúng bằng 100",
    });
export type MatchWeightsInput = z.infer<typeof matchWeightsSchema>;

export const SETTING_SCHEMAS: Record<SettingKey, z.ZodType> = {
    "challenge.maxEstimatedHours": z.number().int().min(1).max(400),
    "results.deadlineDays": z.number().int().min(1).max(90),
    "appeal.windowDays": z.number().int().min(1).max(30),
    "retention.days": z.number().int().min(0).max(365),
    "profile.minCompleteness": z.number().int().min(0).max(100),
    "match.enabled": z.boolean(),
    "match.cosineLow": z.number().min(0).max(1),
    "match.cosineHigh": z.number().min(0).max(1),
    "match.weights": matchWeightsSchema,
    "match.algorithmVersion": z.number().int().min(1),
    "terms.version": z.string().trim().min(1).max(40),
};

const settingKeys = Object.keys(SETTING_DEFAULTS) as [SettingKey, ...SettingKey[]];

export const updateSettingSchema = z.object({
    key: z.enum(settingKeys),
    value: z.unknown(),
});

export const staffFilterSchema = paginationSchema.extend({
    status: z.enum(USER_STATUS).optional(),
    q: z.string().trim().max(120).optional(),
});
export type StaffFilter = z.infer<typeof staffFilterSchema>;

export const createStaffSchema = z.object({
    name: z.string().trim().min(2, "Họ tên tối thiểu 2 ký tự").max(120),
    email: z.string().trim().toLowerCase().email("Email không hợp lệ").max(200),
});
export type CreateStaffInput = z.infer<typeof createStaffSchema>;

export const auditLogFilterSchema = paginationSchema.extend({
    actorId: z.string().uuid().optional(),
    action: z.string().trim().min(1).max(120).optional(),
    entityType: z.string().trim().min(1).max(80).optional(),
    entityId: z.string().trim().min(1).max(120).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
});
export type AuditLogFilter = z.infer<typeof auditLogFilterSchema>;

export const activeChallengeFilterSchema = paginationSchema.extend({
    status: z.enum(["OPEN", "SCREENING", "IN_PROGRESS", "GRADING"]).optional(),
    q: z.string().trim().max(120).optional(),
});
export type ActiveChallengeFilter = z.infer<typeof activeChallengeFilterSchema>;

export const appealFilterSchema = paginationSchema.extend({
    status: z.enum(APPEAL_STATUS).optional(),
    challengeId: z.string().uuid().optional(),
});
export type AppealFilter = z.infer<typeof appealFilterSchema>;

export const resolveAppealSchema = z.object({
    decision: z.enum(["UPHELD", "ADJUSTED"]),
    resolution: z.string().trim().min(1, "Bắt buộc nhập quyết định phúc tra").max(2000),
});

export const reportViolationSchema = z.object({
    challengeId: z.string().uuid("Mã bài toán không hợp lệ"),
    reason: z.string().trim().min(1, "Bắt buộc nhập lý do báo cáo").max(2000),
});

export const violationReportFilterSchema = paginationSchema.extend({
    status: z.enum(REPORT_STATUS).optional(),
    challengeId: z.string().uuid().optional(),
});
export type ViolationReportFilter = z.infer<typeof violationReportFilterSchema>;

export const resolveViolationReportSchema = z.object({
    status: z.enum(["RESOLVED", "DISMISSED"]),
    resolution: z.string().trim().min(1, "Bắt buộc nhập kết quả xử lý").max(2000),
});
export type ResolveViolationReportInput = z.infer<typeof resolveViolationReportSchema>;

export const aiDistributionFilterSchema = z.object({
    challengeId: z.string().uuid().optional(),
    facultyId: z.string().uuid().optional(),
    majorId: z.string().uuid().optional(),
});
export type AiDistributionFilter = z.infer<typeof aiDistributionFilterSchema>;

export const matchFeedbackFilterSchema = paginationSchema.extend({
    status: z.enum(FEEDBACK_STATUS).optional(),
    challengeId: z.string().uuid().optional(),
});
export type MatchFeedbackFilter = z.infer<typeof matchFeedbackFilterSchema>;

export const reviewFeedbackSchema = z.object({
    note: z.string().trim().max(1000).optional(),
});

export const createAlgorithmVersionSchema = z.object({
    weights: matchWeightsSchema,
    reason: z.string().trim().min(1, "Bắt buộc nhập lý do thay đổi trọng số").max(1000),
});
export type CreateAlgorithmVersionInput = z.infer<typeof createAlgorithmVersionSchema>;

export const toggleAiSchema = z.object({
    enabled: z.boolean(),
});

export const paginationOnlySchema = paginationSchema;
export type PaginationFilter = z.infer<typeof paginationSchema>;
