import "server-only";

import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { moduleLogger } from "@/lib/logger";
import { cached } from "@/lib/redis";
import type { Actor } from "@/lib/session";
import { listPublicChallenges } from "@/modules/challenge/queries";
import type { WorkMode } from "@/modules/common/enums";

const log = moduleLogger("home-data");

export interface HomeStats {
    openChallenges: number;
    verifiedCompanies: number;
    students: number;
    hiredStudents: number;
}

export interface HomeChallengeSkill {
    skillId: string;
    name: string;
    slug: string;
    kind: string;
    level: number;
}

export interface HomeChallengeItem {
    id: string;
    title: string;
    summary: string;
    field: string;
    position: string;
    workMode: WorkMode;
    location: string;
    benefitType: string;
    benefitMin: number | null;
    benefitMax: number | null;
    estimatedHours: number;
    candidateSlots: number;
    positions: number;
    applyDeadline: string | null;
    companyName: string;
    companySlug: string;
    companyLogoUrl: string | null;
    applicationsCount: number;
    fitScore: number | null;
    skills: HomeChallengeSkill[];
}

export interface HomeVerifiedCompany {
    id: string;
    name: string;
    slug: string;
    description: string;
    industry: string;
    size: string;
    address: string;
    logoUrl: string | null;
    verifiedAt: string | null;
    openChallengesCount: number;
    hiredStudentsCount: number;
}

export interface HomeData {
    stats: HomeStats;
    openChallenges: HomeChallengeItem[];
    verifiedCompanies: HomeVerifiedCompany[];
}

export type HomeDataResult =
    | { ok: true; data: HomeData }
    | { ok: false; message: string };

function toIso(value: unknown): string | null {
    if (!value) return null;
    if (value instanceof Date) return value.toISOString();
    if (typeof value === "string") return value;
    return null;
}

function mapChallengeRow(row: Record<string, unknown>): HomeChallengeItem {
    const rawSkills = Array.isArray(row.skills) ? row.skills : [];
    const skills: HomeChallengeSkill[] = rawSkills.map((s) => {
        const item = s as Record<string, unknown>;
        return {
            skillId: String(item.skillId ?? ""),
            name: String(item.name ?? ""),
            slug: String(item.slug ?? ""),
            kind: String(item.kind ?? "REQUIRED"),
            level: Number(item.level ?? 3),
        };
    });

    return {
        id: String(row.id ?? ""),
        title: String(row.title ?? ""),
        summary: String(row.summary ?? ""),
        field: String(row.field ?? ""),
        position: String(row.position ?? ""),
        workMode: (row.workMode as WorkMode) ?? "HYBRID",
        location: String(row.location ?? ""),
        benefitType: String(row.benefitType ?? ""),
        benefitMin: row.benefitMin != null ? Number(row.benefitMin) : null,
        benefitMax: row.benefitMax != null ? Number(row.benefitMax) : null,
        estimatedHours: Number(row.estimatedHours ?? 0),
        candidateSlots: Number(row.candidateSlots ?? 0),
        positions: Number(row.positions ?? 0),
        applyDeadline: toIso(row.applyDeadline),
        companyName: String(row.companyName ?? ""),
        companySlug: String(row.companySlug ?? ""),
        companyLogoUrl: typeof row.companyLogoUrl === "string" ? row.companyLogoUrl : null,
        applicationsCount: Number(row.applicationsCount ?? 0),
        fitScore: row.fitScore != null ? Number(row.fitScore) : null,
        skills,
    };
}

async function loadHomeStats(): Promise<HomeStats> {
    return cached("pub:home:stats", 60, async () => {
        const [openRow, companyRow, studentRow, hiredRow] = await Promise.all([
            db
                .select({ count: sql<number>`count(*)::int` })
                .from(schema.challenges)
                .where(eq(schema.challenges.status, "OPEN")),
            db
                .select({ count: sql<number>`count(*)::int` })
                .from(schema.companies)
                .where(eq(schema.companies.status, "VERIFIED")),
            db
                .select({ count: sql<number>`count(*)::int` })
                .from(schema.studentProfiles),
            db
                .select({ count: sql<number>`count(*)::int` })
                .from(schema.applications)
                .where(eq(schema.applications.status, "SELECTED")),
        ]);

        return {
            openChallenges: openRow[0]?.count ?? 0,
            verifiedCompanies: companyRow[0]?.count ?? 0,
            students: studentRow[0]?.count ?? 0,
            hiredStudents: hiredRow[0]?.count ?? 0,
        };
    });
}

async function loadVerifiedCompanies(limit = 6): Promise<HomeVerifiedCompany[]> {
    return cached(`pub:home:companies:${limit}`, 60, async () => {
        const rows = await db
            .select({
                id: schema.companies.id,
                name: schema.companies.name,
                slug: schema.companies.slug,
                description: schema.companies.description,
                industry: schema.companies.industry,
                size: schema.companies.size,
                address: schema.companies.address,
                logoUrl: schema.companies.logoUrl,
                verifiedAt: schema.companies.verifiedAt,
            })
            .from(schema.companies)
            .where(eq(schema.companies.status, "VERIFIED"))
            .orderBy(desc(schema.companies.verifiedAt), desc(schema.companies.createdAt))
            .limit(limit);

        if (rows.length === 0) return [];

        const companyIds = rows.map((r) => r.id);
        const [openCounts, hiredCounts] = await Promise.all([
            db
                .select({
                    companyId: schema.challenges.companyId,
                    count: sql<number>`count(*)::int`,
                })
                .from(schema.challenges)
                .where(and(inArray(schema.challenges.companyId, companyIds), eq(schema.challenges.status, "OPEN")))
                .groupBy(schema.challenges.companyId),
            db
                .select({
                    companyId: schema.challenges.companyId,
                    count: sql<number>`count(*)::int`,
                })
                .from(schema.applications)
                .innerJoin(schema.challenges, eq(schema.applications.challengeId, schema.challenges.id))
                .where(and(inArray(schema.challenges.companyId, companyIds), eq(schema.applications.status, "SELECTED")))
                .groupBy(schema.challenges.companyId),
        ]);

        const openMap = new Map(openCounts.map((r) => [r.companyId, r.count]));
        const hiredMap = new Map(hiredCounts.map((r) => [r.companyId, r.count]));

        return rows.map((r) => ({
            id: r.id,
            name: r.name,
            slug: r.slug,
            description: r.description,
            industry: r.industry,
            size: r.size,
            address: r.address,
            logoUrl: r.logoUrl,
            verifiedAt: r.verifiedAt ? r.verifiedAt.toISOString() : null,
            openChallengesCount: openMap.get(r.id) ?? 0,
            hiredStudentsCount: hiredMap.get(r.id) ?? 0,
        }));
    });
}

export async function getHomeData(actor: Actor | null): Promise<HomeDataResult> {
    try {
        const [stats, challengePage, verifiedCompanies] = await Promise.all([
            loadHomeStats(),
            listPublicChallenges({ limit: 6, sort: "newest" }, actor),
            loadVerifiedCompanies(6),
        ]);

        return {
            ok: true,
            data: {
                stats,
                openChallenges: challengePage.items.map(mapChallengeRow),
                verifiedCompanies,
            },
        };
    } catch (err) {
        log.error({ err: err instanceof Error ? err.message : String(err) }, "failed to load home data");
        return {
            ok: false,
            message: "Không thể tải dữ liệu trang chủ từ hệ thống lúc này. Vui lòng thử lại sau ít phút.",
        };
    }
}
