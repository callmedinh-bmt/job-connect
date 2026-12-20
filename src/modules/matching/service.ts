import { and, eq, sql } from "drizzle-orm";
import { toSql } from "pgvector";
import { db, schema } from "@/lib/db";
import { newId } from "@/lib/ids";
import { moduleLogger } from "@/lib/logger";
import type { Actor } from "@/lib/session";
import { AppError } from "@/modules/common/errors";
import { getSetting } from "@/modules/common/settings";
import { audit, notify, withTx } from "@/modules/common/tx";
import { feedbackBodySchema, type FeedbackBody } from "./dto";
import { EMBEDDING_DIM, getEmbedder, setEmbedderForTests } from "./embedding";
import { buildMatchExplanation } from "./explain";
import { assertMatchFeedbackAccess, assertUuidOrNotFound } from "./policy";
import {
    combineFitWithWeights,
    distribution,
    getExplanation,
    getMatchForStudent,
    isAiMatchEnabled,
    listApplicantScores,
    loadChallengeMatchContext,
    loadStudentMatchContext,
    queryPreviousResultsSummary,
    recommendChallengesForStudent,
    resolveTargetStudentId,
} from "./queries";
import type { MatchComponents, MatchExplanation } from "./schema";
import { calibrateCosine, conditionsScore, evidenceRate, potentialScore, skillMatch, type FitParts } from "./score";
import { buildChallengeText, buildProfileText, hashContent } from "./text";

const log = moduleLogger("matching");

export {
    distribution,
    getExplanation,
    getMatchForStudent,
    listApplicantScores,
    recommendChallengesForStudent,
    setEmbedderForTests,
};

function toVectorArray(vec: Float32Array): number[] {
    if (vec.length !== EMBEDDING_DIM) {
        throw new AppError("INTERNAL", `Kích thước vector embedding không hợp lệ: ${vec.length}`);
    }
    const arr = Array.from(vec);
    toSql(arr);
    return arr;
}

/** Tạo/cập nhật vector hồ sơ sinh viên nếu nội dung hoặc phiên bản model thay đổi. */
export async function ensureProfileEmbedding(
    studentId: string,
): Promise<{ updated: boolean; contentHash: string; modelVersion: string }> {
    assertUuidOrNotFound(studentId, "Không tìm thấy hồ sơ sinh viên");
    const ctx = await loadStudentMatchContext(studentId);
    const skillNameById = new Map(ctx.skills.map((s) => [s.skillId, s.name]));

    const text = buildProfileText(
        ctx.profile,
        ctx.projects.map((p) => ({
            kind: p.kind,
            title: p.title,
            description: p.description,
            issuer: p.issuer,
            skillNames: p.skillIds.map((id) => skillNameById.get(id) ?? "").filter(Boolean),
        })),
        ctx.skills.map((s) => ({ name: s.name, level: s.level, proven: s.proven })),
    );
    const contentHash = hashContent(text);
    const embedder = getEmbedder();

    const [existing] = await db
        .select({ contentHash: schema.profileEmbeddings.contentHash, modelVersion: schema.profileEmbeddings.modelVersion })
        .from(schema.profileEmbeddings)
        .where(eq(schema.profileEmbeddings.studentId, studentId))
        .limit(1);

    if (existing && existing.contentHash === contentHash && existing.modelVersion === embedder.modelVersion) {
        return { updated: false, contentHash, modelVersion: existing.modelVersion };
    }

    const vector = toVectorArray(await embedder.embed(text));
    const modelVersion = embedder.modelVersion;
    const now = new Date();

    await withTx(async (tx) => {
        await tx
            .insert(schema.profileEmbeddings)
            .values({ studentId, embedding: vector, contentHash, modelVersion, createdAt: now, updatedAt: now })
            .onConflictDoUpdate({
                target: schema.profileEmbeddings.studentId,
                set: { embedding: vector, contentHash, modelVersion, updatedAt: now },
            });
        await tx.update(schema.studentProfiles).set({ contentHash, updatedAt: now }).where(eq(schema.studentProfiles.id, studentId));
    });

    log.info({ studentId, modelVersion }, "profile embedding updated");
    return { updated: true, contentHash, modelVersion };
}

/** Tạo/cập nhật vector bài toán nếu nội dung hoặc phiên bản model thay đổi. */
export async function ensureChallengeEmbedding(
    challengeId: string,
): Promise<{ updated: boolean; contentHash: string; modelVersion: string }> {
    assertUuidOrNotFound(challengeId, "Không tìm thấy bài toán");
    const ctx = await loadChallengeMatchContext(challengeId);
    const text = buildChallengeText(ctx.challenge, ctx.chSkills);
    const contentHash = hashContent(text);
    const embedder = getEmbedder();

    const [existing] = await db
        .select({ contentHash: schema.challengeEmbeddings.contentHash, modelVersion: schema.challengeEmbeddings.modelVersion })
        .from(schema.challengeEmbeddings)
        .where(eq(schema.challengeEmbeddings.challengeId, challengeId))
        .limit(1);

    if (existing && existing.contentHash === contentHash && existing.modelVersion === embedder.modelVersion) {
        return { updated: false, contentHash, modelVersion: existing.modelVersion };
    }

    const vector = toVectorArray(await embedder.embed(text));
    const modelVersion = embedder.modelVersion;
    const now = new Date();

    await withTx(async (tx) => {
        await tx
            .insert(schema.challengeEmbeddings)
            .values({ challengeId, embedding: vector, contentHash, modelVersion, createdAt: now, updatedAt: now })
            .onConflictDoUpdate({
                target: schema.challengeEmbeddings.challengeId,
                set: { embedding: vector, contentHash, modelVersion, updatedAt: now },
            });
        await tx.update(schema.challenges).set({ contentHash, updatedAt: now }).where(eq(schema.challenges.id, challengeId));
    });

    log.info({ challengeId, modelVersion }, "challenge embedding updated");
    return { updated: true, contentHash, modelVersion };
}

function collectMissingData(
    student: Awaited<ReturnType<typeof loadStudentMatchContext>>,
    challenge: Awaited<ReturnType<typeof loadChallengeMatchContext>>["challenge"],
): string[] {
    const missing: string[] = [];
    if (student.cvCount === 0) missing.push("Thêm CV");
    if (student.projects.length === 0) missing.push("Thêm ít nhất 1 dự án");
    if (!student.profile.goal.trim() && !student.profile.bio.trim()) missing.push("Mục tiêu nghề nghiệp");
    if (challenge.targetMajorIds.length > 0 && !student.profile.majorId) missing.push("Ngành học");
    if (challenge.targetYears.length > 0 && student.profile.yearOfStudy === null) missing.push("Năm học");
    if (challenge.hoursPerWeek !== null && student.profile.hoursPerWeek === null) missing.push("Số giờ rảnh mỗi tuần");
    if (challenge.workMode !== "REMOTE" && !student.profile.preferredLocation?.trim()) missing.push("Địa điểm làm việc");
    return missing;
}

async function queryPairCosine(challengeId: string, studentId: string) {
    const [row] = await db
        .select({
            cosine: sql<number>`1 - (${schema.profileEmbeddings.embedding} <=> ${schema.challengeEmbeddings.embedding})`,
            profileModelVersion: schema.profileEmbeddings.modelVersion,
        })
        .from(schema.profileEmbeddings)
        .innerJoin(schema.challengeEmbeddings, eq(schema.challengeEmbeddings.challengeId, challengeId))
        .where(eq(schema.profileEmbeddings.studentId, studentId))
        .limit(1);
    return row ?? null;
}

async function findExistingSnapshot(challengeId: string, studentId: string) {
    const [snap] = await db
        .select()
        .from(schema.matchScores)
        .where(
            and(
                eq(schema.matchScores.challengeId, challengeId),
                eq(schema.matchScores.studentId, studentId),
                eq(schema.matchScores.kind, "SNAPSHOT"),
            ),
        )
        .limit(1);
    return snap ?? null;
}

interface ComputedMatchPayload {
    fitScore: number;
    potentialScore: number;
    components: MatchComponents;
    explanation: MatchExplanation;
    algorithmVersion: number;
    modelVersion: string;
    inputHash: string;
}

async function buildMatchPayload(challengeId: string, studentId: string): Promise<ComputedMatchPayload> {
    const [profileEmb, challengeEmb] = await Promise.all([ensureProfileEmbedding(studentId), ensureChallengeEmbedding(challengeId)]);
    const [student, challengeCtx, cosRow, cosineLow, cosineHigh, weights, algorithmVersion] = await Promise.all([
        loadStudentMatchContext(studentId),
        loadChallengeMatchContext(challengeId),
        queryPairCosine(challengeId, studentId),
        getSetting("match.cosineLow"),
        getSetting("match.cosineHigh"),
        getSetting("match.weights"),
        getSetting("match.algorithmVersion"),
    ]);

    const prev = await queryPreviousResultsSummary(studentId, challengeId, student.profile.shareResultsEnabled);
    const reqMatch = skillMatch(challengeCtx.requiredSkills, student.skills);
    const prefMatch = skillMatch(challengeCtx.preferredSkills, student.skills);
    const cosine = cosRow ? Math.max(-1, Math.min(1, Number(cosRow.cosine))) : null;
    const contentScore = cosine !== null ? calibrateCosine(cosine, cosineLow, cosineHigh) : null;
    const condScore = conditionsScore({
        challenge: {
            majorIds: challengeCtx.challenge.targetMajorIds,
            years: challengeCtx.challenge.targetYears,
            hoursPerWeek: challengeCtx.challenge.hoursPerWeek,
            workMode: challengeCtx.challenge.workMode,
            location: challengeCtx.challenge.location,
        },
        student: {
            majorId: student.profile.majorId,
            year: student.profile.yearOfStudy,
            hoursPerWeek: student.profile.hoursPerWeek,
            location: student.profile.preferredLocation,
            openToRemote: student.profile.openToRemote,
        },
    });

    const components: MatchComponents = {
        required: reqMatch.score === null ? null : Math.round(reqMatch.score),
        content: contentScore === null ? null : Math.round(contentScore),
        preferred: prefMatch.score === null ? null : Math.round(prefMatch.score),
        conditions: condScore === null ? null : Math.round(condScore),
    };
    const parts: FitParts = { required: reqMatch.score, content: contentScore, preferred: prefMatch.score, conditions: condScore };
    const combined = combineFitWithWeights(parts, weights);
    const evRate = evidenceRate(challengeCtx.requiredSkills.map((s) => s.skillId), [...student.provenSkillIds]);
    const pot = potentialScore({ fit: combined.score, previousAvg100: prev.previousAvg100, evidence: evRate });

    const skillNameMap = new Map(challengeCtx.chSkills.map((s) => [s.skillId, s.name]));
    const matchedIds = [...new Set([...reqMatch.matched, ...prefMatch.matched])];
    const explanation = buildMatchExplanation({
        components,
        effectiveWeights: combined.effectiveWeights,
        matchedSkills: matchedIds.map((id) => skillNameMap.get(id) ?? id),
        missingSkills: reqMatch.missing.map((id) => skillNameMap.get(id) ?? id),
        missingData: collectMissingData(student, challengeCtx.challenge),
        potential: {
            used: pot.used,
            unused: pot.unused,
            previousAvg: prev.previousAvg100 !== null ? Number((prev.previousAvg100 / 10).toFixed(2)) : null,
            previousCount: prev.previousCount,
            evidenceRate: evRate !== null ? Math.round(evRate) : null,
        },
    });

    const modelVersion = cosRow?.profileModelVersion ?? profileEmb.modelVersion;
    const inputHash = hashContent(
        JSON.stringify({
            challengeId,
            studentId,
            profileHash: profileEmb.contentHash,
            challengeHash: challengeEmb.contentHash,
            algorithmVersion,
            modelVersion,
            cosineLow,
            cosineHigh,
            weights,
            previousCount: prev.previousCount,
            previousAvg100: prev.previousAvg100,
            skills: student.skills.map((s) => [s.skillId, s.level, s.proven]),
        }),
    );

    return { fitScore: combined.score, potentialScore: pot.score, components, explanation, algorithmVersion, modelVersion, inputHash };
}

async function persistMatchScore(
    challengeId: string,
    studentId: string,
    kind: "LIVE" | "SNAPSHOT",
    applicationId: string | null,
    payload: ComputedMatchPayload,
) {
    const now = new Date();
    const rowValues = {
        id: newId(),
        challengeId,
        studentId,
        applicationId,
        kind,
        fitScore: payload.fitScore,
        potentialScore: payload.potentialScore,
        components: payload.components,
        explanation: payload.explanation,
        algorithmVersion: payload.algorithmVersion,
        modelVersion: payload.modelVersion,
        inputHash: payload.inputHash,
        computedAt: now,
        createdAt: now,
        updatedAt: now,
    };

    return withTx(async (tx) => {
        if (kind === "SNAPSHOT") {
            await tx.insert(schema.matchScores).values(rowValues).onConflictDoNothing({
                target: [schema.matchScores.challengeId, schema.matchScores.studentId, schema.matchScores.kind],
            });
            const [snap] = await tx
                .select()
                .from(schema.matchScores)
                .where(
                    and(
                        eq(schema.matchScores.challengeId, challengeId),
                        eq(schema.matchScores.studentId, studentId),
                        eq(schema.matchScores.kind, "SNAPSHOT"),
                    ),
                )
                .limit(1);
            return snap!;
        }

        const [live] = await tx
            .insert(schema.matchScores)
            .values(rowValues)
            .onConflictDoUpdate({
                target: [schema.matchScores.challengeId, schema.matchScores.studentId, schema.matchScores.kind],
                set: {
                    fitScore: payload.fitScore,
                    potentialScore: payload.potentialScore,
                    components: payload.components,
                    explanation: payload.explanation,
                    algorithmVersion: payload.algorithmVersion,
                    modelVersion: payload.modelVersion,
                    inputHash: payload.inputHash,
                    computedAt: now,
                    updatedAt: now,
                },
            })
            .returning();
        return live!;
    });
}

/**
 * Tính và lưu điểm phù hợp + điểm tiềm năng cho cặp (challengeId, studentId).
 * - Trả null khi AI bị tắt (match.enabled=false hoặc AI_ENABLED=false).
 * - kind="SNAPSHOT" chỉ ghi một lần lúc ứng tuyển, không tự đổi khi hồ sơ thay đổi.
 * - Tuyệt đối không thay đổi trạng thái đơn ứng tuyển.
 */
export async function computeMatch(
    challengeId: string,
    studentId: string,
    opts: { snapshot?: boolean; applicationId?: string } = {},
) {
    assertUuidOrNotFound(challengeId, "Không tìm thấy bài toán");
    assertUuidOrNotFound(studentId, "Không tìm thấy hồ sơ sinh viên");
    if (!(await isAiMatchEnabled())) return null;

    if (opts.snapshot) {
        const existingSnap = await findExistingSnapshot(challengeId, studentId);
        if (existingSnap) return existingSnap;
    }

    const payload = await buildMatchPayload(challengeId, studentId);
    const kind = opts.snapshot ? "SNAPSHOT" : "LIVE";
    const saved = await persistMatchScore(challengeId, studentId, kind, opts.applicationId ?? null, payload);

    log.info({ challengeId, studentId, kind, fitScore: saved.fitScore }, "match score computed");
    return saved;
}

/** Ghi nhận phản hồi "Báo điểm chưa đúng" và gửi thông báo tới cán bộ nhà trường (SCHOOL). */
export async function reportWrongScore(actor: Actor, rawInput: FeedbackBody): Promise<{ id: string; status: "OPEN" }> {
    const parsed = feedbackBodySchema.safeParse(rawInput);
    if (!parsed.success) {
        throw new AppError("VALIDATION", parsed.error.issues[0]?.message ?? "Dữ liệu phản hồi không hợp lệ");
    }
    const { challengeId, studentId, message } = parsed.data;
    const targetStudentId = resolveTargetStudentId(actor, studentId);

    const [[challenge], [student], [appRow]] = await Promise.all([
        db.select({ id: schema.challenges.id, companyId: schema.challenges.companyId, title: schema.challenges.title }).from(schema.challenges).where(eq(schema.challenges.id, challengeId)).limit(1),
        db.select({ id: schema.studentProfiles.id }).from(schema.studentProfiles).where(eq(schema.studentProfiles.id, targetStudentId)).limit(1),
        db
            .select({ id: schema.applications.id, purgedAt: schema.applications.purgedAt })
            .from(schema.applications)
            .where(and(eq(schema.applications.challengeId, challengeId), eq(schema.applications.studentId, targetStudentId)))
            .limit(1),
    ]);
    if (!challenge || !student) throw new AppError("NOT_FOUND", "Không tìm thấy thông tin phù hợp");

    assertMatchFeedbackAccess(actor, targetStudentId, challenge.companyId, Boolean(appRow && appRow.purgedAt === null));

    const feedbackId = newId();
    await withTx(async (tx, after) => {
        await tx.insert(schema.matchFeedback).values({ id: feedbackId, userId: actor.id, challengeId, studentId: targetStudentId, message, status: "OPEN" });
        await audit(tx, {
            actorId: actor.id,
            action: "matching.feedback_reported",
            entityType: "match_feedback",
            entityId: feedbackId,
            after: { challengeId, studentId: targetStudentId },
            requestId: actor.requestId,
        });

        const schoolUsers = await tx
            .select({ id: schema.users.id })
            .from(schema.users)
            .where(and(eq(schema.users.role, "SCHOOL"), eq(schema.users.status, "ACTIVE")));

        for (const u of schoolUsers) {
            await notify(tx, after, {
                userId: u.id,
                type: "AI_FEEDBACK",
                title: "Phản hồi mới về điểm AI",
                body: `Có phản hồi "điểm chưa đúng" cho bài toán "${challenge.title}".`,
                link: "/school/ai",
                dedupeKey: `ai_feedback:${feedbackId}:${u.id}`,
            });
        }
    });

    log.info({ feedbackId, challengeId, requestId: actor.requestId }, "match feedback reported");
    return { id: feedbackId, status: "OPEN" };
}
