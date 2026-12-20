import { z } from "zod";

export const registerSchema = z
    .object({
        name: z.string().trim().min(2, "Họ tên tối thiểu 2 ký tự").max(120, "Họ tên tối đa 120 ký tự"),
        email: z.string().trim().email("Email không hợp lệ").max(255),
        password: z
            .string()
            .min(8, "Mật khẩu tối thiểu 8 ký tự")
            .max(128, "Mật khẩu tối đa 128 ký tự"),
        role: z.enum(["STUDENT", "COMPANY"], {
            error: "Chỉ cho phép đăng ký với vai trò STUDENT hoặc COMPANY",
        }),
        companyName: z.string().trim().min(2, "Tên doanh nghiệp tối thiểu 2 ký tự").max(200).optional(),
    })
    .superRefine((val, ctx) => {
        if (val.role === "COMPANY" && (!val.companyName || val.companyName.trim().length < 2)) {
            ctx.addIssue({
                code: "custom",
                path: ["companyName"],
                message: "Doanh nghiệp cần nhập tên công ty",
            });
        }
    });

export type RegisterInput = z.infer<typeof registerSchema>;
