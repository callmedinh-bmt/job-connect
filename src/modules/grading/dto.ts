import { z } from "zod";

export const scoreEntrySchema = z.object({
    criterionId: z.string().uuid(),
    score: z.number().min(0).max(10).refine((n) => Number.isInteger(n * 2), "Điểm theo bước 0,5"),
    comment: z.string().trim().max(3000).default(""),
});
export const saveScoresSchema = z.object({ entries: z.array(scoreEntrySchema).min(1).max(8) });
export type SaveScoresInput = z.infer<typeof saveScoresSchema>;
