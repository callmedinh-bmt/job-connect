import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { moduleLogger } from "@/lib/logger";
import type { JobMap } from "@/lib/queue/jobs";
import { computeMatch, ensureChallengeEmbedding, ensureProfileEmbedding } from "@/modules/matching/service";

const log = moduleLogger("worker:ai");
const RECOMPUTE_BATCH_SIZE = 20;

/** Xử lý job tạo/cập nhật embedding hồ sơ sinh viên (idempotent theo contentHash). */
export async function handleEmbedProfile(data: JobMap["embed.profile"]) {
    try {
        const res = await ensureProfileEmbedding(data.studentId);
        log.info({ studentId: data.studentId, updated: res.updated, modelVersion: res.modelVersion }, "embed.profile done");
        return res;
    } catch (err) {
        log.error({ studentId: data.studentId, err: err instanceof Error ? err.message : String(err) }, "embed.profile failed");
        throw err;
    }
}

/** Xử lý job tạo/cập nhật embedding bài toán (idempotent theo contentHash). */
export async function handleEmbedChallenge(data: JobMap["embed.challenge"]) {
    try {
        const res = await ensureChallengeEmbedding(data.challengeId);
        log.info({ challengeId: data.challengeId, updated: res.updated, modelVersion: res.modelVersion }, "embed.challenge done");
        return res;
    } catch (err) {
        log.error({ challengeId: data.challengeId, err: err instanceof Error ? err.message : String(err) }, "embed.challenge failed");
        throw err;
    }
}

/** Xử lý job tính điểm phù hợp và tiềm năng cho cặp (challengeId, studentId). */
export async function handleMatchCompute(data: JobMap["match.compute"]) {
    try {
        const res = await computeMatch(data.challengeId, data.studentId, {
            applicationId: data.applicationId,
            snapshot: data.snapshot,
        });
        log.info(
            { challengeId: data.challengeId, studentId: data.studentId, snapshot: Boolean(data.snapshot), computed: Boolean(res) },
            "match.compute done",
        );
        return res;
    } catch (err) {
        log.error(
            { challengeId: data.challengeId, studentId: data.studentId, err: err instanceof Error ? err.message : String(err) },
            "match.compute failed",
        );
        throw err;
    }
}

async function collectInterestedStudentIds(challengeId: string): Promise<string[]> {
    const [appliedRows, bookmarkRows, liveRows] = await Promise.all([
        db
            .select({ studentId: schema.applications.studentId })
            .from(schema.applications)
            .where(and(eq(schema.applications.challengeId, challengeId), isNull(schema.applications.purgedAt))),
        db
            .select({ studentId: schema.studentProfiles.id })
            .from(schema.bookmarks)
            .innerJoin(schema.studentProfiles, eq(schema.bookmarks.userId, schema.studentProfiles.userId))
            .where(eq(schema.bookmarks.challengeId, challengeId)),
        db
            .select({ studentId: schema.matchScores.studentId })
            .from(schema.matchScores)
            .where(and(eq(schema.matchScores.challengeId, challengeId), eq(schema.matchScores.kind, "LIVE"))),
    ]);

    const ids = new Set<string>();
    for (const r of appliedRows) ids.add(r.studentId);
    for (const r of bookmarkRows) ids.add(r.studentId);
    for (const r of liveRows) ids.add(r.studentId);
    return [...ids];
}

/**
 * Tính lại điểm LIVE cho mọi sinh viên đã ứng tuyển hoặc quan tâm bài toán theo lô nhỏ.
 * Không ghi đè bản SNAPSHOT. Lỗi model được log và ném lại để BullMQ thử lại, không làm sập worker.
 */
export async function handleMatchRecomputeChallenge(
    data: JobMap["match.recompute-challenge"],
): Promise<{ total: number; computed: number }> {
    try {
        await ensureChallengeEmbedding(data.challengeId);
        const studentIds = await collectInterestedStudentIds(data.challengeId);
        let computed = 0;

        for (let i = 0; i < studentIds.length; i += RECOMPUTE_BATCH_SIZE) {
            const batch = studentIds.slice(i, i + RECOMPUTE_BATCH_SIZE);
            for (const studentId of batch) {
                const res = await computeMatch(data.challengeId, studentId, { snapshot: false });
                if (res) computed += 1;
            }
        }

        log.info({ challengeId: data.challengeId, total: studentIds.length, computed }, "match.recompute-challenge done");
        return { total: studentIds.length, computed };
    } catch (err) {
        log.error(
            { challengeId: data.challengeId, err: err instanceof Error ? err.message : String(err) },
            "match.recompute-challenge failed",
        );
        throw err;
    }
}
