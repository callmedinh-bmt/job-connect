import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { toSql } from "pgvector";
import { db, schema } from "@/lib/db";
import type { Actor } from "@/lib/session";
import { AppError } from "@/modules/common/errors";
import { getSetting } from "@/modules/common/settings";
import type { MatchComponents, MatchExplanation } from "./schema";
import {
    FIT_WEIGHTS,
    calibrateCosine,
    combineFit,
    conditionsScore,
    fitLabel,
    skillMatch,
    type Combined,
    type FitComponent,
    type FitLabel,
    type FitParts,
    type RequiredSkill,
    type StudentSkill,
} from "./score";
import { getExplanationProvider, toExplanationInput } from "./explain";
import { assertCompanyChallengeMember, assertMatchViewAccess, assertStudentActor, assertUuidOrNotFound } from "./policy";

export type MatchAvailabilityStatus = "READY" | "PENDING" | "DISABLED" | "HIDDEN_BY_STUDENT";

export interface StudentMatchView {
    status: "READY" | "PENDING" | "DISABLED";
    fitScore: number | null;
    label: FitLabel | null;
    components: MatchComponents | null;
    explanation: MatchExplanation | null;
    algorithmVersion?: number;
    modelVersion?: string;
    computedAt?: Date;
}

export interface MatchExplainView {
    status: MatchAvailabilityStatus;
    kind?: "LIVE" | "SNAPSHOT";
    fitScore: number | null;
    potentialScore: number | null;
    label: FitLabel | null;
    components: MatchComponents | null;
    explanation: MatchExplanation | null;
    summaryLines?: string[];
    algorithmVersion?: number;
    modelVersion?: string;
    computedAt?: Date;
}

export interface RecommendationItem {
    challengeId: string;
    title: string;
    companyName: string;
    workMode: string;
    location: string;
    applyDeadline: Date | null;
    fitScore: number;
    label: FitLabel;
    components: MatchComponents;
    matchedSkills: string[];
    missingSkills: string[];
}

export interface DistributionBin {
    range: string;
    min: number;
    max: number;
    count: number;
}

export interface MatchDistributionView {
    challengeId: string;
    totalApplicants: number;
    hiddenByStudentCount: number;
    pendingCount: number;
    avgFitScore: number | null;
    avgPotentialScore: number | null;
    fitBins: DistributionBin[];
    potentialBins: DistributionBin[];
}

export async function isAiMatchEnabled(): Promise<boolean> {
    if (process.env.AI_ENABLED === "false") return false;
    return getSetting("match.enabled");
}

function redistributeCustomWeights(used: FitComponent[], weights: Record<FitComponent, number>): Partial<Record<FitComponent, number>> {
    const totalWeight = used.reduce((sum, k) => sum + weights[k], 0);
    const items = used.map((k) => {
        const exact = (weights[k] * 100) / totalWeight;
        return { key: k, floorVal: Math.floor(exact), remainder: (weights[k] * 100) % totalWeight };
    });
    const remaining = 100 - items.reduce((sum, i) => sum + i.floorVal, 0);
    const sorted = [...items].sort((a, b) => b.remainder - a.remainder);
    for (let i = 0; i < remaining; i++) sorted[i]!.floorVal += 1;
    const out: Partial<Record<FitComponent, number>> = {};
    for (const item of items) out[item.key] = item.floorVal;
    return out;
}

/** Kết hợp điểm theo trọng số cấu hình (dùng combineFit mặc định nếu trùng FIT_WEIGHTS). */
export function combineFitWithWeights(parts: FitParts, weights: Record<FitComponent, number>): Combined {
    const isDefault =
        weights.required === FIT_WEIGHTS.required &&
        weights.content === FIT_WEIGHTS.content &&
        weights.preferred === FIT_WEIGHTS.preferred &&
        weights.conditions === FIT_WEIGHTS.conditions;
    if (isDefault) return combineFit(parts);

    const keys = Object.keys(FIT_WEIGHTS) as FitComponent[];
    const used = keys.filter((k) => parts[k] !== null && weights[k] > 0);
    if (used.length === 0) return { score: 0, used: [], effectiveWeights: {} };

    const totalWeight = used.reduce((sum, k) => sum + weights[k], 0);
    const weightedSum = used.reduce((sum, k) => sum + weights[k] * parts[k]!, 0);
    const score = Math.floor((2 * weightedSum + totalWeight) / (2 * totalWeight));
    return { score, used, effectiveWeights: redistributeCustomWeights(used, weights) };
}

export async function loadStudentMatchContext(studentId: string) {
    const [profile] = await db
        .select({
            id: schema.studentProfiles.id,
            majorId: schema.studentProfiles.majorId,
            yearOfStudy: schema.studentProfiles.yearOfStudy,
            hoursPerWeek: schema.studentProfiles.hoursPerWeek,
            preferredLocation: schema.studentProfiles.preferredLocation,
            openToRemote: schema.studentProfiles.openToRemote,
            headline: schema.studentProfiles.headline,
            bio: schema.studentProfiles.bio,
            goal: schema.studentProfiles.goal,
            shareResultsEnabled: schema.studentProfiles.shareResultsEnabled,
            aiScoreVisible: schema.studentProfiles.aiScoreVisible,
            contentHash: schema.studentProfiles.contentHash,
        })
        .from(schema.studentProfiles)
        .where(eq(schema.studentProfiles.id, studentId))
        .limit(1);
    if (!profile) throw new AppError("NOT_FOUND", "Không tìm thấy hồ sơ sinh viên");

    const [projects, rawSkills, cvCountRow] = await Promise.all([
        db
            .select({
                kind: schema.studentProjects.kind,
                title: schema.studentProjects.title,
                description: schema.studentProjects.description,
                issuer: schema.studentProjects.issuer,
                skillIds: schema.studentProjects.skillIds,
            })
            .from(schema.studentProjects)
            .where(eq(schema.studentProjects.studentId, studentId)),
        db
            .select({
                skillId: schema.studentSkills.skillId,
                name: schema.skills.name,
                level: schema.studentSkills.level,
                evidenceUrl: schema.studentSkills.evidenceUrl,
            })
            .from(schema.studentSkills)
            .innerJoin(schema.skills, eq(schema.skills.id, schema.studentSkills.skillId))
            .where(eq(schema.studentSkills.studentId, studentId)),
        db
            .select({ count: sql<number>`count(*)::int` })
            .from(schema.studentCvs)
            .where(eq(schema.studentCvs.studentId, studentId)),
    ]);

    const provenSkillIds = new Set<string>();
    for (const p of projects) {
        for (const sid of p.skillIds) provenSkillIds.add(sid);
    }
    for (const s of rawSkills) {
        if (s.evidenceUrl && s.evidenceUrl.trim().length > 0) provenSkillIds.add(s.skillId);
    }

    const skillsWithProven: (StudentSkill & { name: string })[] = rawSkills.map((s) => ({
        skillId: s.skillId,
        name: s.name,
        level: s.level,
        proven: provenSkillIds.has(s.skillId),
    }));

    return { profile, projects, skills: skillsWithProven, provenSkillIds, cvCount: cvCountRow[0]?.count ?? 0 };
}

export async function loadChallengeMatchContext(challengeId: string) {
    const [challenge] = await db
        .select({
            id: schema.challenges.id,
            companyId: schema.challenges.companyId,
            status: schema.challenges.status,
            title: schema.challenges.title,
            context: schema.challenges.context,
            problem: schema.challenges.problem,
            requirements: schema.challenges.requirements,
            deliverables: schema.challenges.deliverables,
            workMode: schema.challenges.workMode,
            location: schema.challenges.location,
            targetYears: schema.challenges.targetYears,
            targetMajorIds: schema.challenges.targetMajorIds,
            hoursPerWeek: schema.challenges.hoursPerWeek,
            contentHash: schema.challenges.contentHash,
            applyDeadline: schema.challenges.applyDeadline,
        })
        .from(schema.challenges)
        .where(eq(schema.challenges.id, challengeId))
        .limit(1);
    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");

    const chSkills = await db
        .select({
            skillId: schema.challengeSkills.skillId,
            name: schema.skills.name,
            kind: schema.challengeSkills.kind,
            level: schema.challengeSkills.level,
        })
        .from(schema.challengeSkills)
        .innerJoin(schema.skills, eq(schema.skills.id, schema.challengeSkills.skillId))
        .where(eq(schema.challengeSkills.challengeId, challengeId));

    const requiredSkills: RequiredSkill[] = chSkills.filter((s) => s.kind === "REQUIRED").map((s) => ({ skillId: s.skillId, name: s.name, level: s.level }));
    const preferredSkills: RequiredSkill[] = chSkills.filter((s) => s.kind === "PREFERRED").map((s) => ({ skillId: s.skillId, name: s.name, level: s.level }));

    return { challenge, chSkills, requiredSkills, preferredSkills };
}

export async function queryPreviousResultsSummary(
    studentId: string,
    excludeChallengeId: string,
    shareResultsEnabled: boolean,
): Promise<{ previousAvg100: number | null; previousCount: number }> {
    if (!shareResultsEnabled) return { previousAvg100: null, previousCount: 0 };

    const rows = await db
        .select({ total: schema.results.total })
        .from(schema.results)
        .innerJoin(schema.applications, eq(schema.applications.id, schema.results.applicationId))
        .where(
            and(
                eq(schema.applications.studentId, studentId),
                isNotNull(schema.results.publishedAt),
                ne(schema.applications.challengeId, excludeChallengeId),
            ),
        );
    if (rows.length === 0) return { previousAvg100: null, previousCount: 0 };

    const sum100 = rows.reduce((sum, r) => sum + Number(r.total) * 10, 0);
    return { previousAvg100: sum100 / rows.length, previousCount: rows.length };
}

function sanitizeStudentExplanation(explanation: MatchExplanation): MatchExplanation {
    if (!explanation.potential) return explanation;
    return {
        ...explanation,
        potential: {
            used: explanation.potential.used,
            unused: explanation.potential.unused,
            previousAvg: null,
            previousCount: 0,
            evidenceRate: null,
        },
    };
}

/** Sinh viên xem trạng thái/điểm phù hợp cho một bài toán (trả PENDING nếu chưa có điểm, DISABLED nếu tắt AI). */
export async function getMatchForStudent(actor: Actor, challengeId: string): Promise<StudentMatchView> {
    const studentId = assertStudentActor(actor);
    assertUuidOrNotFound(challengeId, "Không tìm thấy bài toán");

    if (!(await isAiMatchEnabled())) {
        return { status: "DISABLED", fitScore: null, label: null, components: null, explanation: null };
    }

    const rows = await db
        .select({
            kind: schema.matchScores.kind,
            fitScore: schema.matchScores.fitScore,
            components: schema.matchScores.components,
            explanation: schema.matchScores.explanation,
            algorithmVersion: schema.matchScores.algorithmVersion,
            modelVersion: schema.matchScores.modelVersion,
            computedAt: schema.matchScores.computedAt,
        })
        .from(schema.matchScores)
        .where(and(eq(schema.matchScores.challengeId, challengeId), eq(schema.matchScores.studentId, studentId)))
        .orderBy(asc(schema.matchScores.kind));

    const row = rows.find((r) => r.kind === "LIVE") ?? rows[0];
    if (!row) {
        return { status: "PENDING", fitScore: null, label: null, components: null, explanation: null };
    }

    return {
        status: "READY",
        fitScore: row.fitScore,
        label: fitLabel(row.fitScore),
        components: row.components,
        explanation: sanitizeStudentExplanation(row.explanation),
        algorithmVersion: row.algorithmVersion,
        modelVersion: row.modelVersion,
        computedAt: row.computedAt,
    };
}

async function fetchOpenCandidateIds(studentId: string, studentSkillIds: string[], candidateLimit: number) {
    const [embRow] = await db
        .select({ embedding: schema.profileEmbeddings.embedding })
        .from(schema.profileEmbeddings)
        .where(eq(schema.profileEmbeddings.studentId, studentId))
        .limit(1);

    const vectorRows = embRow
        ? await db
              .select({
                  challengeId: schema.challengeEmbeddings.challengeId,
                  cosine: sql<number>`1 - (${schema.challengeEmbeddings.embedding} <=> ${toSql(embRow.embedding)}::vector)`,
              })
              .from(schema.challengeEmbeddings)
              .innerJoin(schema.challenges, eq(schema.challenges.id, schema.challengeEmbeddings.challengeId))
              .where(eq(schema.challenges.status, "OPEN"))
              .orderBy(sql`${schema.challengeEmbeddings.embedding} <=> ${toSql(embRow.embedding)}::vector`)
              .limit(candidateLimit)
        : [];

    const skillRows = studentSkillIds.length
        ? await db
              .select({
                  challengeId: schema.challengeSkills.challengeId,
                  overlap: sql<number>`count(*)::int`,
              })
              .from(schema.challengeSkills)
              .innerJoin(schema.challenges, eq(schema.challenges.id, schema.challengeSkills.challengeId))
              .where(and(eq(schema.challenges.status, "OPEN"), inArray(schema.challengeSkills.skillId, studentSkillIds)))
              .groupBy(schema.challengeSkills.challengeId)
              .orderBy(desc(sql`count(*)`))
              .limit(candidateLimit)
        : [];

    const cosineByChallenge = new Map<string, number>();
    for (const r of vectorRows) cosineByChallenge.set(r.challengeId, Math.max(-1, Math.min(1, Number(r.cosine))));

    const ids = new Set<string>([...vectorRows.map((r) => r.challengeId), ...skillRows.map((r) => r.challengeId)]);
    return { hasEmbedding: Boolean(embRow), candidateIds: [...ids], cosineByChallenge };
}

function scoreCandidateChallenge(params: {
    challenge: {
        id: string;
        title: string;
        companyName: string;
        workMode: "ONSITE" | "REMOTE" | "HYBRID";
        location: string;
        applyDeadline: Date | null;
        targetYears: number[];
        targetMajorIds: string[];
        hoursPerWeek: number | null;
    };
    skills: { skillId: string; name: string; kind: "REQUIRED" | "PREFERRED"; level: number }[];
    student: Awaited<ReturnType<typeof loadStudentMatchContext>>;
    cosine: number | null;
    cosineLow: number;
    cosineHigh: number;
    weights: Record<FitComponent, number>;
}): RecommendationItem {
    const reqSkills = params.skills.filter((s) => s.kind === "REQUIRED").map((s) => ({ skillId: s.skillId, name: s.name, level: s.level }));
    const prefSkills = params.skills.filter((s) => s.kind === "PREFERRED").map((s) => ({ skillId: s.skillId, name: s.name, level: s.level }));
    const nameMap = new Map(params.skills.map((s) => [s.skillId, s.name]));

    const req = skillMatch(reqSkills, params.student.skills);
    const pref = skillMatch(prefSkills, params.student.skills);
    const content = params.cosine !== null ? calibrateCosine(params.cosine, params.cosineLow, params.cosineHigh) : null;
    const conditions = conditionsScore({
        challenge: {
            majorIds: params.challenge.targetMajorIds,
            years: params.challenge.targetYears,
            hoursPerWeek: params.challenge.hoursPerWeek,
            workMode: params.challenge.workMode,
            location: params.challenge.location,
        },
        student: {
            majorId: params.student.profile.majorId,
            year: params.student.profile.yearOfStudy,
            hoursPerWeek: params.student.profile.hoursPerWeek,
            location: params.student.profile.preferredLocation,
            openToRemote: params.student.profile.openToRemote,
        },
    });

    const parts: FitParts = { required: req.score, content, preferred: pref.score, conditions };
    const combined = combineFitWithWeights(parts, params.weights);
    const matchedIds = [...new Set([...req.matched, ...pref.matched])];

    const components: MatchComponents = {
        required: req.score === null ? null : Math.round(req.score),
        content: content === null ? null : Math.round(content),
        preferred: pref.score === null ? null : Math.round(pref.score),
        conditions: conditions === null ? null : Math.round(conditions),
    };

    return {
        challengeId: params.challenge.id,
        title: params.challenge.title,
        companyName: params.challenge.companyName,
        workMode: params.challenge.workMode,
        location: params.challenge.location,
        applyDeadline: params.challenge.applyDeadline,
        fitScore: combined.score,
        label: fitLabel(combined.score),
        components,
        matchedSkills: matchedIds.map((id) => nameMap.get(id) ?? id),
        missingSkills: req.missing.map((id) => nameMap.get(id) ?? id),
    };
}

async function fetchChallengesWithSkills(candidateIds: string[]) {
    const [challengeRows, skillRows] = await Promise.all([
        db
            .select({
                id: schema.challenges.id,
                title: schema.challenges.title,
                companyName: schema.companies.name,
                workMode: schema.challenges.workMode,
                location: schema.challenges.location,
                applyDeadline: schema.challenges.applyDeadline,
                targetYears: schema.challenges.targetYears,
                targetMajorIds: schema.challenges.targetMajorIds,
                hoursPerWeek: schema.challenges.hoursPerWeek,
            })
            .from(schema.challenges)
            .innerJoin(schema.companies, eq(schema.companies.id, schema.challenges.companyId))
            .where(and(eq(schema.challenges.status, "OPEN"), inArray(schema.challenges.id, candidateIds))),
        db
            .select({
                challengeId: schema.challengeSkills.challengeId,
                skillId: schema.challengeSkills.skillId,
                name: schema.skills.name,
                kind: schema.challengeSkills.kind,
                level: schema.challengeSkills.level,
            })
            .from(schema.challengeSkills)
            .innerJoin(schema.skills, eq(schema.skills.id, schema.challengeSkills.skillId))
            .where(inArray(schema.challengeSkills.challengeId, candidateIds)),
    ]);

    const skillsByChallenge = new Map<string, typeof skillRows>();
    for (const s of skillRows) {
        const arr = skillsByChallenge.get(s.challengeId);
        if (arr) arr.push(s);
        else skillsByChallenge.set(s.challengeId, [s]);
    }
    return { challengeRows, skillsByChallenge };
}

/** Gợi ý bài toán OPEN cho sinh viên bằng pgvector (HNSW) kết hợp trùng kỹ năng, rồi tính điểm đầy đủ và sắp xếp. */
export async function recommendChallengesForStudent(
    actor: Actor,
    rawLimit = 10,
): Promise<{ status: "READY" | "PENDING" | "DISABLED"; items: RecommendationItem[] }> {
    const studentId = assertStudentActor(actor);
    const limit = Math.min(50, Math.max(1, Math.floor(rawLimit)));
    if (!(await isAiMatchEnabled())) return { status: "DISABLED", items: [] };

    const student = await loadStudentMatchContext(studentId);
    const { hasEmbedding, candidateIds, cosineByChallenge } = await fetchOpenCandidateIds(
        studentId,
        student.skills.map((s) => s.skillId),
        Math.max(limit * 3, 30),
    );
    if (candidateIds.length === 0) {
        return { status: hasEmbedding ? "READY" : "PENDING", items: [] };
    }

    const [{ challengeRows, skillsByChallenge }, cosineLow, cosineHigh, weights] = await Promise.all([
        fetchChallengesWithSkills(candidateIds),
        getSetting("match.cosineLow"),
        getSetting("match.cosineHigh"),
        getSetting("match.weights"),
    ]);

    const scored = challengeRows.map((ch) =>
        scoreCandidateChallenge({
            challenge: ch,
            skills: skillsByChallenge.get(ch.id) ?? [],
            student,
            cosine: cosineByChallenge.get(ch.id) ?? null,
            cosineLow,
            cosineHigh,
            weights,
        }),
    );

    scored.sort((a, b) => {
        if (b.fitScore !== a.fitScore) return b.fitScore - a.fitScore;
        return (a.applyDeadline?.getTime() ?? Number.MAX_SAFE_INTEGER) - (b.applyDeadline?.getTime() ?? Number.MAX_SAFE_INTEGER);
    });

    return { status: "READY", items: scored.slice(0, limit) };
}

export function resolveTargetStudentId(actor: Actor, studentId?: string): string {
    if (actor.role === "STUDENT") {
        const own = assertStudentActor(actor);
        if (studentId && studentId !== own) throw new AppError("NOT_FOUND", "Không tìm thấy thông tin phù hợp");
        return own;
    }
    if (!studentId) throw new AppError("VALIDATION", "Thiếu mã sinh viên");
    assertUuidOrNotFound(studentId, "Không tìm thấy sinh viên");
    return studentId;
}

/** Xem giải thích chi tiết điểm AI theo quyền (ẩn nếu sinh viên tắt aiScoreVisible; ẩn potentialScore với sinh viên). */
export async function getExplanation(actor: Actor, challengeId: string, studentId?: string): Promise<MatchExplainView> {
    assertUuidOrNotFound(challengeId, "Không tìm thấy bài toán");
    const targetStudentId = resolveTargetStudentId(actor, studentId);

    const [[challenge], [student], [appRow]] = await Promise.all([
        db.select({ id: schema.challenges.id, companyId: schema.challenges.companyId }).from(schema.challenges).where(eq(schema.challenges.id, challengeId)).limit(1),
        db.select({ id: schema.studentProfiles.id, aiScoreVisible: schema.studentProfiles.aiScoreVisible }).from(schema.studentProfiles).where(eq(schema.studentProfiles.id, targetStudentId)).limit(1),
        db
            .select({ id: schema.applications.id, purgedAt: schema.applications.purgedAt })
            .from(schema.applications)
            .where(and(eq(schema.applications.challengeId, challengeId), eq(schema.applications.studentId, targetStudentId)))
            .limit(1),
    ]);
    if (!challenge || !student) throw new AppError("NOT_FOUND", "Không tìm thấy thông tin phù hợp");

    const hasActiveApp = Boolean(appRow && appRow.purgedAt === null);
    assertMatchViewAccess(actor, targetStudentId, challenge.companyId, hasActiveApp);

    if (!(await isAiMatchEnabled())) {
        return { status: "DISABLED", fitScore: null, potentialScore: null, label: null, components: null, explanation: null };
    }
    if (actor.role === "COMPANY" && !student.aiScoreVisible) {
        return { status: "HIDDEN_BY_STUDENT", fitScore: null, potentialScore: null, label: null, components: null, explanation: null };
    }

    const scoreRows = await db
        .select()
        .from(schema.matchScores)
        .where(and(eq(schema.matchScores.challengeId, challengeId), eq(schema.matchScores.studentId, targetStudentId)));

    const preferredKind = actor.role === "STUDENT" ? "LIVE" : "SNAPSHOT";
    const row = scoreRows.find((r) => r.kind === preferredKind) ?? scoreRows[0];
    if (!row) {
        return { status: "PENDING", fitScore: null, potentialScore: null, label: null, components: null, explanation: null };
    }

    const explanation = actor.role === "STUDENT" ? sanitizeStudentExplanation(row.explanation) : row.explanation;
    const summaryLines = await getExplanationProvider().explain(toExplanationInput(row.fitScore, explanation));

    return {
        status: "READY",
        kind: row.kind,
        fitScore: row.fitScore,
        potentialScore: actor.role === "STUDENT" ? null : row.potentialScore,
        label: fitLabel(row.fitScore),
        components: row.components,
        explanation,
        summaryLines,
        algorithmVersion: row.algorithmVersion,
        modelVersion: row.modelVersion,
        computedAt: row.computedAt,
    };
}

function buildFiveBins(values: number[]): DistributionBin[] {
    const bins: DistributionBin[] = [
        { range: "0-19", min: 0, max: 19, count: 0 },
        { range: "20-39", min: 20, max: 39, count: 0 },
        { range: "40-59", min: 40, max: 59, count: 0 },
        { range: "60-79", min: 60, max: 79, count: 0 },
        { range: "80-100", min: 80, max: 100, count: 0 },
    ];
    for (const v of values) {
        const clamped = Math.max(0, Math.min(100, Math.round(v)));
        const idx = clamped >= 80 ? 4 : Math.floor(clamped / 20);
        bins[idx]!.count += 1;
    }
    return bins;
}

/** Phân bố điểm AI của toàn bộ ứng viên trong một bài toán (chỉ COMPANY sở hữu bài hoặc SCHOOL). */
export async function distribution(actor: Actor, challengeId: string): Promise<MatchDistributionView> {
    assertUuidOrNotFound(challengeId, "Không tìm thấy bài toán");
    const [challenge] = await db
        .select({ id: schema.challenges.id, companyId: schema.challenges.companyId })
        .from(schema.challenges)
        .where(eq(schema.challenges.id, challengeId))
        .limit(1);
    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");

    if (actor.role !== "SCHOOL") {
        assertCompanyChallengeMember(actor, challenge.companyId);
    }

    const rows = await db
        .select({
            studentId: schema.applications.studentId,
            aiScoreVisible: schema.studentProfiles.aiScoreVisible,
            fitScore: schema.matchScores.fitScore,
            potentialScore: schema.matchScores.potentialScore,
        })
        .from(schema.applications)
        .innerJoin(schema.studentProfiles, eq(schema.studentProfiles.id, schema.applications.studentId))
        .leftJoin(
            schema.matchScores,
            and(eq(schema.matchScores.applicationId, schema.applications.id), eq(schema.matchScores.kind, "SNAPSHOT")),
        )
        .where(and(eq(schema.applications.challengeId, challengeId), isNull(schema.applications.purgedAt)));

    let hiddenByStudentCount = 0;
    let pendingCount = 0;
    const fits: number[] = [];
    const potentials: number[] = [];

    for (const r of rows) {
        if (!r.aiScoreVisible) {
            hiddenByStudentCount += 1;
            continue;
        }
        if (r.fitScore === null) {
            pendingCount += 1;
            continue;
        }
        fits.push(r.fitScore);
        if (r.potentialScore !== null) potentials.push(r.potentialScore);
    }

    const avg = (arr: number[]) => (arr.length > 0 ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null);

    return {
        challengeId,
        totalApplicants: rows.length,
        hiddenByStudentCount,
        pendingCount,
        avgFitScore: avg(fits),
        avgPotentialScore: avg(potentials),
        fitBins: buildFiveBins(fits),
        potentialBins: buildFiveBins(potentials),
    };
}

/** Danh sách điểm AI của ứng viên trong một bài toán (tôn trọng aiScoreVisible). */
export async function listApplicantScores(actor: Actor, challengeId: string) {
    assertUuidOrNotFound(challengeId, "Không tìm thấy bài toán");
    const [challenge] = await db
        .select({ id: schema.challenges.id, companyId: schema.challenges.companyId })
        .from(schema.challenges)
        .where(eq(schema.challenges.id, challengeId))
        .limit(1);
    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");

    if (actor.role !== "SCHOOL") {
        assertCompanyChallengeMember(actor, challenge.companyId);
    }

    const rows = await db
        .select({
            applicationId: schema.applications.id,
            studentId: schema.applications.studentId,
            aiScoreVisible: schema.studentProfiles.aiScoreVisible,
            fitScore: schema.matchScores.fitScore,
            potentialScore: schema.matchScores.potentialScore,
            components: schema.matchScores.components,
        })
        .from(schema.applications)
        .innerJoin(schema.studentProfiles, eq(schema.studentProfiles.id, schema.applications.studentId))
        .leftJoin(
            schema.matchScores,
            and(eq(schema.matchScores.applicationId, schema.applications.id), eq(schema.matchScores.kind, "SNAPSHOT")),
        )
        .where(and(eq(schema.applications.challengeId, challengeId), isNull(schema.applications.purgedAt)))
        .orderBy(desc(schema.applications.appliedAt));

    return rows.map((r) => {
        if (!r.aiScoreVisible) {
            return { applicationId: r.applicationId, studentId: r.studentId, status: "HIDDEN_BY_STUDENT" as const, fitScore: null, potentialScore: null };
        }
        if (r.fitScore === null) {
            return { applicationId: r.applicationId, studentId: r.studentId, status: "PENDING" as const, fitScore: null, potentialScore: null };
        }
        return { applicationId: r.applicationId, studentId: r.studentId, status: "READY" as const, fitScore: r.fitScore, potentialScore: r.potentialScore, components: r.components };
    });
}
