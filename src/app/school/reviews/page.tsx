import { and, asc, desc, eq, lt, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { getSetting } from "@/modules/common/settings";
import {
    ReviewQueueView,
    type PendingReviewRow,
    type ReviewHistoryRow,
} from "@/components/school/review/review-queue-view";

const PAGE_LIMIT = 20;

interface PageProps {
    searchParams: Promise<{
        tab?: string;
        q?: string;
        wait?: string;
        decision?: string;
        cursor?: string;
    }>;
}

function escapeLike(value: string): string {
    return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function decodeCursor(raw?: string): { t: string; id: string } | null {
    if (!raw) return null;
    try {
        const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as { t?: string; id?: string };
        if (typeof parsed.t === "string" && typeof parsed.id === "string") {
            const dt = new Date(parsed.t);
            if (!Number.isNaN(dt.getTime())) return { t: parsed.t, id: parsed.id };
        }
    } catch {
        // Bỏ qua cursor lỗi định dạng.
    }
    return null;
}

function encodeCursor(t: Date, id: string): string {
    return Buffer.from(JSON.stringify({ t: t.toISOString(), id }), "utf8").toString("base64url");
}

export default async function SchoolReviewsPage({ searchParams }: PageProps) {
    await requirePageActor("SCHOOL");
    const sp = await searchParams;
    const tab: "pending" | "history" = sp.tab === "history" ? "history" : "pending";
    const q = sp.q?.trim() || "";
    const cursor = decodeCursor(sp.cursor);
    const now = new Date();

    const [maxEstimatedHours, [pendingCountRow], [historyCountRow]] = await Promise.all([
        getSetting("challenge.maxEstimatedHours"),
        db
            .select({ count: sql<number>`count(*)::int` })
            .from(schema.challenges)
            .where(eq(schema.challenges.status, "PENDING_REVIEW")),
        db.select({ count: sql<number>`count(*)::int` }).from(schema.challengeReviews),
    ]);

    let pendingItems: PendingReviewRow[] = [];
    let historyItems: ReviewHistoryRow[] = [];
    let nextCursor: string | null = null;

    if (tab === "pending") {
        const conds: SQL[] = [eq(schema.challenges.status, "PENDING_REVIEW")];
        if (q) {
            const pattern = `%${escapeLike(q)}%`;
            conds.push(sql`(
                f_unaccent(lower(${schema.challenges.title})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'
                OR f_unaccent(lower(${schema.companies.name})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'
            )`);
        }
        if (sp.wait === "24h") {
            conds.push(lt(schema.challenges.updatedAt, new Date(now.getTime() - 24 * 3_600_000)));
        } else if (sp.wait === "48h") {
            conds.push(lt(schema.challenges.updatedAt, new Date(now.getTime() - 48 * 3_600_000)));
        }
        if (cursor) {
            const dt = new Date(cursor.t);
            conds.push(
                or(
                    sql`${schema.challenges.updatedAt} > ${dt}`,
                    and(eq(schema.challenges.updatedAt, dt), sql`${schema.challenges.id} > ${cursor.id}::uuid`),
                )!,
            );
        }

        const rows = await db
            .select({
                id: schema.challenges.id,
                title: schema.challenges.title,
                companyId: schema.challenges.companyId,
                companyName: schema.companies.name,
                field: schema.challenges.field,
                estimatedHours: schema.challenges.estimatedHours,
                version: schema.challenges.version,
                updatedAt: schema.challenges.updatedAt,
            })
            .from(schema.challenges)
            .innerJoin(schema.companies, eq(schema.challenges.companyId, schema.companies.id))
            .where(and(...conds))
            .orderBy(asc(schema.challenges.updatedAt), asc(schema.challenges.id))
            .limit(PAGE_LIMIT + 1);

        const hasMore = rows.length > PAGE_LIMIT;
        const pageRows = hasMore ? rows.slice(0, PAGE_LIMIT) : rows;
        const last = pageRows[pageRows.length - 1];
        nextCursor = hasMore && last ? encodeCursor(last.updatedAt, last.id) : null;

        pendingItems = pageRows.map((r) => ({
            id: r.id,
            title: r.title,
            companyId: r.companyId,
            companyName: r.companyName,
            field: r.field,
            estimatedHours: r.estimatedHours,
            version: r.version,
            submittedAt: r.updatedAt.toISOString(),
            waitHours: Math.max(0, Math.round(((now.getTime() - r.updatedAt.getTime()) / 3_600_000) * 10) / 10),
        }));
    } else {
        const conds: SQL[] = [];
        if (q) {
            const pattern = `%${escapeLike(q)}%`;
            conds.push(sql`(
                f_unaccent(lower(${schema.challenges.title})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'
                OR f_unaccent(lower(${schema.companies.name})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'
            )`);
        }
        if (sp.decision === "APPROVE" || sp.decision === "REQUEST_CHANGES" || sp.decision === "REJECT") {
            conds.push(eq(schema.challengeReviews.decision, sp.decision));
        }
        if (cursor) {
            const dt = new Date(cursor.t);
            conds.push(
                or(
                    lt(schema.challengeReviews.createdAt, dt),
                    and(eq(schema.challengeReviews.createdAt, dt), sql`${schema.challengeReviews.id} < ${cursor.id}::uuid`),
                )!,
            );
        }

        const rows = await db
            .select({
                id: schema.challengeReviews.id,
                challengeId: schema.challengeReviews.challengeId,
                challengeTitle: schema.challenges.title,
                challengeStatus: schema.challenges.status,
                companyId: schema.companies.id,
                companyName: schema.companies.name,
                reviewerName: schema.users.name,
                decision: schema.challengeReviews.decision,
                reason: schema.challengeReviews.reason,
                version: schema.challengeReviews.version,
                createdAt: schema.challengeReviews.createdAt,
            })
            .from(schema.challengeReviews)
            .innerJoin(schema.challenges, eq(schema.challengeReviews.challengeId, schema.challenges.id))
            .innerJoin(schema.companies, eq(schema.challenges.companyId, schema.companies.id))
            .innerJoin(schema.users, eq(schema.challengeReviews.reviewerId, schema.users.id))
            .where(conds.length > 0 ? and(...conds) : undefined)
            .orderBy(desc(schema.challengeReviews.createdAt), desc(schema.challengeReviews.id))
            .limit(PAGE_LIMIT + 1);

        const hasMore = rows.length > PAGE_LIMIT;
        const pageRows = hasMore ? rows.slice(0, PAGE_LIMIT) : rows;
        const last = pageRows[pageRows.length - 1];
        nextCursor = hasMore && last ? encodeCursor(last.createdAt, last.id) : null;

        historyItems = pageRows.map((r) => ({
            id: r.id,
            challengeId: r.challengeId,
            challengeTitle: r.challengeTitle,
            challengeStatus: r.challengeStatus,
            companyId: r.companyId,
            companyName: r.companyName,
            reviewerName: r.reviewerName,
            decision: r.decision,
            reason: r.reason,
            version: r.version,
            createdAt: r.createdAt.toISOString(),
        }));
    }

    return (
        <ReviewQueueView
            tab={tab}
            pendingCount={pendingCountRow?.count ?? 0}
            historyCount={historyCountRow?.count ?? 0}
            maxEstimatedHours={maxEstimatedHours}
            pendingItems={pendingItems}
            historyItems={historyItems}
            nextCursor={nextCursor}
        />
    );
}
