import { z } from "zod";
import { CHALLENGE_STATUS } from "../common/enums";

export const companyReportQuerySchema = z.object({
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    companyId: z.string().uuid().optional(),
});
export type CompanyReportQuery = z.infer<typeof companyReportQuerySchema>;

export const schoolReportQuerySchema = z.object({
    term: z.string().trim().max(32).optional(),
    facultyId: z.string().uuid().optional(),
    majorId: z.string().uuid().optional(),
    companyId: z.string().uuid().optional(),
});
export type SchoolReportQuery = z.infer<typeof schoolReportQuerySchema>;

export const companyChallengesQuerySchema = z.object({
    status: z.enum(CHALLENGE_STATUS).optional(),
    q: z.string().trim().max(100).optional(),
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type CompanyChallengesQuery = z.infer<typeof companyChallengesQuerySchema>;

export const bookmarksQuerySchema = z.object({
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type BookmarksQuery = z.infer<typeof bookmarksQuerySchema>;
