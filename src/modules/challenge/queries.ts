import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { cached } from "@/lib/redis";
import type { Actor } from "@/lib/session";
import { AppError } from "@/modules/common/errors";
import type { Page } from "@/modules/common/types";
import { publicFilterSchema, type PublicFilter } from "./dto";
import { assertUuidOrNotFound, canViewChallenge } from "./policy";

const {
    applications,
    bookmarks,
    challengeAttachments,
    challengeCriteria,
    challengeQuestions,
    challenges,
    challengeSkills,
    companies,
    matchScores,
    skills,
    users,
} = schema;

interface CursorPayload {
    v: string | number | null;
    id: string;
}

function escapeLike(value: string): string {
    return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function encodeCursor(payload: CursorPayload): string {
    return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeCursor(cursor: string): CursorPayload {
    try {
        const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as Partial<CursorPayload>;
        if (!parsed || typeof parsed.id !== "string" || !("v" in parsed)) {
            throw new Error("invalid");
        }
        assertUuidOrNotFound(parsed.id, "Con trỏ phân trang không hợp lệ");
        return { v: parsed.v ?? null, id: parsed.id };
    } catch {
        throw new AppError("VALIDATION", "Con trỏ phân trang không hợp lệ");
    }
}

function buildPublicFilters(filter: PublicFilter, studentId: string | null): SQL[] {
    const conditions: SQL[] = [eq(challenges.status, "OPEN")];

    if (filter.q && filter.q.length > 0) {
        const pattern = `%${escapeLike(filter.q)}%`;
        conditions.push(sql`(
            f_unaccent(lower(${challenges.title})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'
            OR f_unaccent(lower(${challenges.summary})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'
            OR similarity(f_unaccent(lower(${challenges.title})), f_unaccent(lower(${filter.q}))) > 0.3
        )`);
    }
    if (filter.field) conditions.push(eq(challenges.field, filter.field));
    if (filter.workMode) conditions.push(eq(challenges.workMode, filter.workMode));
    if (filter.location) {
        const locPattern = `%${escapeLike(filter.location)}%`;
        conditions.push(sql`f_unaccent(lower(${challenges.location})) ILIKE f_unaccent(lower(${locPattern})) ESCAPE '\\'`);
    }
    if (filter.benefitMin != null) {
        conditions.push(sql`COALESCE(${challenges.benefitMax}, ${challenges.benefitMin}) >= ${filter.benefitMin}`);
    }
    if (filter.deadlineBefore) conditions.push(lte(challenges.applyDeadline, filter.deadlineBefore));
    if (filter.maxHours != null) conditions.push(lte(challenges.estimatedHours, filter.maxHours));
    if (filter.skillIds && filter.skillIds.length > 0) {
        const list = sql.join(filter.skillIds.map((id) => sql`${id}::uuid`), sql`, `);
        conditions.push(sql`EXISTS (
            SELECT 1 FROM challenge_skills cs
            WHERE cs.challenge_id = ${challenges.id} AND cs.skill_id IN (${list})
        )`);
    }
    if (filter.minFit != null && studentId) {
        conditions.push(sql`COALESCE(${matchScores.fitScore}, 0) >= ${filter.minFit}`);
    }
    return conditions;
}

type EffectiveSort = "newest" | "deadline" | "benefit" | "fit";

function buildSortAndCursor(
    sort: EffectiveSort,
    cursor: CursorPayload | null,
): { orderBy: SQL[]; cursorCondition: SQL | null } {
    if (sort === "deadline") {
        const orderBy = [sql`${challenges.applyDeadline} ASC NULLS LAST`, asc(challenges.id)];
        if (!cursor) return { orderBy, cursorCondition: null };
        if (cursor.v === null) {
            return { orderBy, cursorCondition: and(isNull(challenges.applyDeadline), sql`${challenges.id} > ${cursor.id}::uuid`)! };
        }
        const dt = new Date(String(cursor.v));
        return {
            orderBy,
            cursorCondition: or(
                sql`${challenges.applyDeadline} > ${dt}`,
                and(eq(challenges.applyDeadline, dt), sql`${challenges.id} > ${cursor.id}::uuid`),
                isNull(challenges.applyDeadline),
            )!,
        };
    }

    if (sort === "benefit") {
        const expr = sql`COALESCE(${challenges.benefitMax}, ${challenges.benefitMin}, -1)`;
        const orderBy = [sql`${expr} DESC`, desc(challenges.id)];
        if (!cursor) return { orderBy, cursorCondition: null };
        const val = Number(cursor.v ?? -1);
        return {
            orderBy,
            cursorCondition: or(
                sql`${expr} < ${val}`,
                and(sql`${expr} = ${val}`, sql`${challenges.id} < ${cursor.id}::uuid`),
            )!,
        };
    }

    if (sort === "fit") {
        const expr = sql`COALESCE(${matchScores.fitScore}, -1)`;
        const orderBy = [sql`${expr} DESC`, desc(challenges.id)];
        if (!cursor) return { orderBy, cursorCondition: null };
        const val = Number(cursor.v ?? -1);
        return {
            orderBy,
            cursorCondition: or(
                sql`${expr} < ${val}`,
                and(sql`${expr} = ${val}`, sql`${challenges.id} < ${cursor.id}::uuid`),
            )!,
        };
    }

    const orderBy = [desc(challenges.createdAt), desc(challenges.id)];
    if (!cursor) return { orderBy, cursorCondition: null };
    const dt = new Date(String(cursor.v));
    return {
        orderBy,
        cursorCondition: or(
            sql`${challenges.createdAt} < ${dt}`,
            and(eq(challenges.createdAt, dt), sql`${challenges.id} < ${cursor.id}::uuid`),
        )!,
    };
}

function cursorValueForRow(
    sort: EffectiveSort,
    row: { id: string; createdAt: Date; applyDeadline: Date | null; benefitMin: number | null; benefitMax: number | null; fitScore: number | null },
): CursorPayload {
    if (sort === "deadline") return { v: row.applyDeadline ? row.applyDeadline.toISOString() : null, id: row.id };
    if (sort === "benefit") return { v: row.benefitMax ?? row.benefitMin ?? -1, id: row.id };
    if (sort === "fit") return { v: row.fitScore ?? -1, id: row.id };
    return { v: row.createdAt.toISOString(), id: row.id };
}

async function batchLoadCardRelations(challengeIds: string[], userId: string | null) {
    if (challengeIds.length === 0) {
        return {
            skillsByChallenge: new Map<string, { skillId: string; name: string; slug: string; kind: string; level: number }[]>(),
            appCountByChallenge: new Map<string, number>(),
            bookmarkedIds: new Set<string>(),
        };
    }

    const [skillRows, appCounts, bookmarkRows] = await Promise.all([
        db
            .select({
                challengeId: challengeSkills.challengeId,
                skillId: challengeSkills.skillId,
                name: skills.name,
                slug: skills.slug,
                kind: challengeSkills.kind,
                level: challengeSkills.level,
            })
            .from(challengeSkills)
            .innerJoin(skills, eq(challengeSkills.skillId, skills.id))
            .where(inArray(challengeSkills.challengeId, challengeIds)),
        db
            .select({
                challengeId: applications.challengeId,
                count: sql<number>`count(*)::int`,
            })
            .from(applications)
            .where(and(inArray(applications.challengeId, challengeIds), ne(applications.status, "WITHDRAWN")))
            .groupBy(applications.challengeId),
        userId
            ? db
                .select({ challengeId: bookmarks.challengeId })
                .from(bookmarks)
                .where(and(eq(bookmarks.userId, userId), inArray(bookmarks.challengeId, challengeIds)))
            : Promise.resolve([]),
    ]);

    const skillsByChallenge = new Map<string, { skillId: string; name: string; slug: string; kind: string; level: number }[]>();
    for (const r of skillRows) {
        const list = skillsByChallenge.get(r.challengeId);
        const item = { skillId: r.skillId, name: r.name, slug: r.slug, kind: r.kind, level: r.level };
        if (list) list.push(item);
        else skillsByChallenge.set(r.challengeId, [item]);
    }

    const appCountByChallenge = new Map(appCounts.map((r) => [r.challengeId, r.count]));
    const bookmarkedIds = new Set(bookmarkRows.map((b) => b.challengeId));
    return { skillsByChallenge, appCountByChallenge, bookmarkedIds };
}

async function queryPublicChallenges(filter: PublicFilter, actor: Actor | null): Promise<Page<Record<string, unknown>>> {
    const studentId = actor?.studentId ?? null;
    const effectiveSort: EffectiveSort = filter.sort === "fit" && !studentId ? "newest" : filter.sort;
    const cursor = filter.cursor ? decodeCursor(filter.cursor) : null;

    const conditions = buildPublicFilters(filter, studentId);
    const { orderBy, cursorCondition } = buildSortAndCursor(effectiveSort, cursor);
    if (cursorCondition) conditions.push(cursorCondition);

    const baseQuery = db
        .select({
            id: challenges.id,
            companyId: challenges.companyId,
            status: challenges.status,
            title: challenges.title,
            summary: challenges.summary,
            field: challenges.field,
            position: challenges.position,
            workMode: challenges.workMode,
            location: challenges.location,
            benefitType: challenges.benefitType,
            benefitMin: challenges.benefitMin,
            benefitMax: challenges.benefitMax,
            estimatedHours: challenges.estimatedHours,
            candidateSlots: challenges.candidateSlots,
            positions: challenges.positions,
            opensAt: challenges.opensAt,
            applyDeadline: challenges.applyDeadline,
            workStartsAt: challenges.workStartsAt,
            submitDeadline: challenges.submitDeadline,
            createdAt: challenges.createdAt,
            companyName: companies.name,
            companySlug: companies.slug,
            companyLogoUrl: companies.logoUrl,
            fitScore: studentId ? matchScores.fitScore : sql<number | null>`null`,
        })
        .from(challenges)
        .innerJoin(companies, eq(challenges.companyId, companies.id));

    const joinedQuery = studentId
        ? baseQuery.leftJoin(
            matchScores,
            and(
                eq(matchScores.challengeId, challenges.id),
                eq(matchScores.studentId, studentId),
                eq(matchScores.kind, "LIVE"),
            ),
        )
        : baseQuery;

    const rows = await joinedQuery
        .where(and(...conditions))
        .orderBy(...orderBy)
        .limit(filter.limit + 1);

    const hasMore = rows.length > filter.limit;
    const pageRows = hasMore ? rows.slice(0, filter.limit) : rows;
    const nextCursor = hasMore && pageRows.length > 0
        ? encodeCursor(cursorValueForRow(effectiveSort, pageRows[pageRows.length - 1]!))
        : null;

    const { skillsByChallenge, appCountByChallenge, bookmarkedIds } = await batchLoadCardRelations(
        pageRows.map((r) => r.id),
        actor?.id ?? null,
    );

    const items = pageRows.map((r) => ({
        ...r,
        skills: skillsByChallenge.get(r.id) ?? [],
        applicationsCount: appCountByChallenge.get(r.id) ?? 0,
        bookmarked: actor ? bookmarkedIds.has(r.id) : false,
    }));

    return { items, nextCursor };
}

function buildCacheKey(filter: PublicFilter): string {
    const normalized = {
        q: filter.q ?? null,
        field: filter.field ?? null,
        skillIds: filter.skillIds ? [...filter.skillIds].sort() : null,
        workMode: filter.workMode ?? null,
        location: filter.location ?? null,
        benefitMin: filter.benefitMin ?? null,
        deadlineBefore: filter.deadlineBefore ? filter.deadlineBefore.toISOString() : null,
        maxHours: filter.maxHours ?? null,
        sort: filter.sort,
        cursor: filter.cursor ?? null,
        limit: filter.limit,
    };
    return `pub:challenges:${createHash("sha1").update(JSON.stringify(normalized)).digest("hex")}`;
}

/** Danh sách công khai: cache Redis ("pub:") khi chưa đăng nhập; Redis lỗi vẫn chạy bình thường. */
export async function listPublicChallenges(
    filter: PublicFilter,
    actor: Actor | null,
): Promise<Page<Record<string, unknown>>> {
    const parsed = publicFilterSchema.parse(filter);
    if (!actor) {
        return cached(buildCacheKey(parsed), 60, () => queryPublicChallenges(parsed, null));
    }
    return queryPublicChallenges(parsed, actor);
}

/** Chi tiết bài toán: kiểm tra quyền xem theo trạng thái & vai trò, nạp kèm skills, criteria, hỏi đáp, số đơn. */
export async function getChallengeDetail(actor: Actor | null, id: string): Promise<Record<string, unknown>> {
    assertUuidOrNotFound(id);

    const [row] = await db
        .select({
            challenge: challenges,
            company: {
                id: companies.id,
                name: companies.name,
                slug: companies.slug,
                logoUrl: companies.logoUrl,
                industry: companies.industry,
                size: companies.size,
                status: companies.status,
            },
        })
        .from(challenges)
        .innerJoin(companies, eq(challenges.companyId, companies.id))
        .where(eq(challenges.id, id))
        .limit(1);

    if (!row || !canViewChallenge(actor, row.challenge)) {
        throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    }

    const [skillRows, criteriaRows, attachmentRows, questionRows, appCountRows, matchRows, bookmarkRow] = await Promise.all([
        db
            .select({
                id: challengeSkills.id,
                skillId: challengeSkills.skillId,
                name: skills.name,
                slug: skills.slug,
                category: skills.category,
                kind: challengeSkills.kind,
                level: challengeSkills.level,
            })
            .from(challengeSkills)
            .innerJoin(skills, eq(challengeSkills.skillId, skills.id))
            .where(eq(challengeSkills.challengeId, id)),
        db
            .select()
            .from(challengeCriteria)
            .where(eq(challengeCriteria.challengeId, id))
            .orderBy(asc(challengeCriteria.position)),
        db
            .select({
                id: challengeAttachments.id,
                fileName: challengeAttachments.fileName,
                mime: challengeAttachments.mime,
                size: challengeAttachments.size,
                createdAt: challengeAttachments.createdAt,
            })
            .from(challengeAttachments)
            .where(eq(challengeAttachments.challengeId, id)),
        db
            .select({
                id: challengeQuestions.id,
                question: challengeQuestions.question,
                answer: challengeQuestions.answer,
                answeredAt: challengeQuestions.answeredAt,
                createdAt: challengeQuestions.createdAt,
                askerName: users.name,
            })
            .from(challengeQuestions)
            .innerJoin(users, eq(challengeQuestions.askerId, users.id))
            .where(eq(challengeQuestions.challengeId, id))
            .orderBy(asc(challengeQuestions.createdAt)),
        db
            .select({ count: sql<number>`count(*)::int` })
            .from(applications)
            .where(and(eq(applications.challengeId, id), ne(applications.status, "WITHDRAWN"))),
        actor?.studentId
            ? db
                .select({
                    fitScore: matchScores.fitScore,
                    components: matchScores.components,
                    explanation: matchScores.explanation,
                    computedAt: matchScores.computedAt,
                })
                .from(matchScores)
                .where(
                    and(
                        eq(matchScores.challengeId, id),
                        eq(matchScores.studentId, actor.studentId),
                        eq(matchScores.kind, "LIVE"),
                    ),
                )
                .limit(1)
            : Promise.resolve([]),
        actor
            ? db
                .select({ challengeId: bookmarks.challengeId })
                .from(bookmarks)
                .where(and(eq(bookmarks.userId, actor.id), eq(bookmarks.challengeId, id)))
                .limit(1)
            : Promise.resolve([]),
    ]);

    return {
        ...row.challenge,
        company: row.company,
        skills: skillRows,
        criteria: criteriaRows,
        attachments: attachmentRows,
        questions: questionRows,
        applicationsCount: appCountRows[0]?.count ?? 0,
        fitScore: matchRows[0]?.fitScore ?? null,
        match: matchRows[0] ?? null,
        bookmarked: bookmarkRow.length > 0,
    };
}
