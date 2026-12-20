import { z } from "zod";
import { MEMBER_ROLES } from "../common/enums";

const httpsUrl = z
    .string()
    .trim()
    .url("Liên kết không hợp lệ")
    .startsWith("https://", "Chỉ nhận liên kết bắt đầu bằng https://")
    .max(500);

export const updateCompanySchema = z
    .object({
        name: z.string().trim().min(2, "Tên công ty tối thiểu 2 ký tự").max(200).optional(),
        description: z.string().trim().max(5000).optional(),
        industry: z.string().trim().min(2).max(120).optional(),
        size: z.string().trim().min(1).max(60).optional(),
        address: z.string().trim().max(300).optional(),
        website: httpsUrl.nullable().optional(),
        logoUrl: httpsUrl.nullable().optional(),
        taxCode: z.string().trim().min(5).max(40).nullable().optional(),
        representative: z.string().trim().min(2).max(120).nullable().optional(),
    })
    .refine((d) => Object.keys(d).length > 0, { message: "Cần ít nhất một trường để cập nhật" });

export type UpdateCompanyInput = z.infer<typeof updateCompanySchema>;

export const requestVerificationSchema = z
    .object({
        verificationId: z.string().uuid().optional(),
        licenseFileKey: z.string().trim().min(1).optional(),
        licenseFileName: z.string().trim().min(1).max(255).optional(),
        taxCode: z.string().trim().min(5).max(40).optional(),
        representative: z.string().trim().min(2).max(120).optional(),
        note: z.string().trim().max(1000).optional(),
    })
    .refine((d) => Boolean(d.verificationId || (d.licenseFileKey && d.licenseFileName)), {
        message: "Cần tải lên tệp giấy phép kinh doanh để gửi xác minh",
    });

export type RequestVerificationInput = z.infer<typeof requestVerificationSchema>;

export const inviteMemberSchema = z.object({
    email: z.string().trim().email("Email không hợp lệ"),
    role: z.enum(MEMBER_ROLES).default("RECRUITER"),
});

export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const updateMemberRoleSchema = z.object({
    userId: z.string().uuid("Mã người dùng không hợp lệ"),
    role: z.enum(MEMBER_ROLES),
});

export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;

export const removeMemberQuerySchema = z.object({
    userId: z.string().uuid("Mã người dùng không hợp lệ"),
});
