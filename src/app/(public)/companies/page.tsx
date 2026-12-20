import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, desc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { Building07, CheckVerified01, MarkerPin01, SearchLg, Users01 } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { CursorPagination } from "@/components/shared/cursor-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { db, schema } from "@/lib/db";

export async function generateMetadata(): Promise<Metadata> {
    return {
        title: "Doanh nghiệp đã xác minh",
        description: "Danh sách doanh nghiệp đã được nhà trường xác minh và đang tuyển dụng sinh viên qua bài toán thực tế trên JobConnect.",
    };
}

type SearchParams = Record<string, string | string[] | undefined>;
const PAGE_LIMIT = 12;

function firstStr(val: string | string[] | undefined): string {
    if (Array.isArray(val)) return val[0] ?? "";
    return val ?? "";
}

function escapeLike(value: string): string {
    return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

interface CompanyCursor {
    createdAt: string;
    id: string;
}

function encodeCursor(c: CompanyCursor): string {
    return Buffer.from(JSON.stringify(c), "utf8").toString("base64url");
}

function decodeCursor(raw: string): CompanyCursor | null {
    try {
        const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<CompanyCursor>;
        if (typeof parsed.createdAt === "string" && typeof parsed.id === "string") {
            return { createdAt: parsed.createdAt, id: parsed.id };
        }
        return null;
    } catch {
        return null;
    }
}

export default async function CompaniesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
    const sp = await searchParams;
    const q = firstStr(sp.q).trim();
    const industry = firstStr(sp.industry).trim();
    const rawCursor = firstStr(sp.cursor).trim();
    const cursor = rawCursor ? decodeCursor(rawCursor) : null;

    const conditions: SQL[] = [eq(schema.companies.status, "VERIFIED")];
    if (q) {
        const pattern = `%${escapeLike(q)}%`;
        conditions.push(sql`(
            f_unaccent(lower(${schema.companies.name})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'
            OR f_unaccent(lower(${schema.companies.industry})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'
            OR f_unaccent(lower(${schema.companies.address})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'
        )`);
    }
    if (industry) {
        conditions.push(eq(schema.companies.industry, industry));
    }
    if (cursor) {
        const dt = new Date(cursor.createdAt);
        conditions.push(
            or(
                sql`${schema.companies.createdAt} < ${dt}`,
                and(eq(schema.companies.createdAt, dt), sql`${schema.companies.id} < ${cursor.id}::uuid`),
            )!,
        );
    }

    const [industryRows, companyRows] = await Promise.all([
        db
            .selectDistinct({ industry: schema.companies.industry })
            .from(schema.companies)
            .where(eq(schema.companies.status, "VERIFIED"))
            .orderBy(asc(schema.companies.industry)),
        db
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
                createdAt: schema.companies.createdAt,
            })
            .from(schema.companies)
            .where(and(...conditions))
            .orderBy(desc(schema.companies.createdAt), desc(schema.companies.id))
            .limit(PAGE_LIMIT + 1),
    ]);

    const hasMore = companyRows.length > PAGE_LIMIT;
    const pageItems = hasMore ? companyRows.slice(0, PAGE_LIMIT) : companyRows;
    const nextCursor =
        hasMore && pageItems.length > 0
            ? encodeCursor({
                  createdAt: pageItems[pageItems.length - 1]!.createdAt.toISOString(),
                  id: pageItems[pageItems.length - 1]!.id,
              })
            : null;

    const companyIds = pageItems.map((c) => c.id);
    const [openChallengeCounts, hiredCounts] =
        companyIds.length > 0
            ? await Promise.all([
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
                      .where(
                          and(
                              inArray(schema.challenges.companyId, companyIds),
                              eq(schema.applications.status, "SELECTED"),
                          ),
                      )
                      .groupBy(schema.challenges.companyId),
              ])
            : [[], []];

    const openMap = new Map(openChallengeCounts.map((r) => [r.companyId, r.count]));
    const hiredMap = new Map(hiredCounts.map((r) => [r.companyId, r.count]));
    const industries = industryRows.map((r) => r.industry).filter(Boolean);

    return (
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-6">
                <header className="flex flex-col gap-1.5">
                    <h1 className="text-2xl font-semibold tracking-tight text-primary sm:text-3xl">
                        Doanh nghiệp đã xác minh
                    </h1>
                    <p className="max-w-2xl text-sm text-secondary">
                        Các doanh nghiệp đã hoàn tất xác minh pháp lý với nhà trường và tham gia tuyển dụng qua bài toán thực tế.
                    </p>
                </header>

                <form
                    method="GET"
                    action="/companies"
                    className="grid grid-cols-1 gap-3 rounded-xl border border-secondary bg-primary p-4 md:grid-cols-12"
                >
                    <div className="relative md:col-span-6">
                        <label htmlFor="company-search" className="sr-only">
                            Tìm kiếm doanh nghiệp
                        </label>
                        <SearchLg
                            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-quaternary"
                            aria-hidden="true"
                        />
                        <input
                            id="company-search"
                            name="q"
                            type="search"
                            defaultValue={q}
                            placeholder="Tìm theo tên doanh nghiệp, lĩnh vực, địa chỉ…"
                            className="w-full rounded-lg border border-primary bg-primary py-2 pr-3 pl-9 text-sm text-primary placeholder:text-placeholder focus:border-brand focus:outline-none"
                        />
                    </div>

                    <div className="md:col-span-4">
                        <label htmlFor="company-industry" className="sr-only">
                            Lĩnh vực hoạt động
                        </label>
                        <select
                            id="company-industry"
                            name="industry"
                            defaultValue={industry}
                            className="w-full rounded-lg border border-primary bg-primary px-3 py-2 text-sm text-primary focus:border-brand focus:outline-none"
                        >
                            <option value="">Tất cả lĩnh vực</option>
                            {industries.map((ind) => (
                                <option key={ind} value={ind}>
                                    {ind}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="flex items-center gap-2 md:col-span-2">
                        <Button type="submit" color="primary" size="sm" className="w-full">
                            Lọc
                        </Button>
                        {(q || industry) && (
                            <Button href="/companies" color="tertiary" size="sm">
                                Xóa
                            </Button>
                        )}
                    </div>
                </form>

                {pageItems.length === 0 ? (
                    <div className="rounded-xl border border-secondary bg-primary">
                        <EmptyState
                            icon={Building07}
                            title="Không tìm thấy doanh nghiệp phù hợp"
                            description="Thử tìm với từ khóa khác hoặc xóa bộ lọc lĩnh vực."
                            action={
                                <Button href="/companies" color="secondary" size="sm">
                                    Xem tất cả doanh nghiệp
                                </Button>
                            }
                        />
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                            {pageItems.map((company) => {
                                const openCount = openMap.get(company.id) ?? 0;
                                const hiredCount = hiredMap.get(company.id) ?? 0;
                                const initials = company.name
                                    .split(/\s+/)
                                    .slice(0, 2)
                                    .map((w) => w[0])
                                    .join("")
                                    .toUpperCase();

                                return (
                                    <article
                                        key={company.id}
                                        className="flex flex-col justify-between gap-4 rounded-xl border border-secondary bg-primary p-5 transition duration-150 hover:border-primary"
                                    >
                                        <div className="flex flex-col gap-3">
                                            <div className="flex items-start gap-3">
                                                {company.logoUrl ? (
                                                    // eslint-disable-next-line @next/next/no-img-element
                                                    <img
                                                        src={company.logoUrl}
                                                        alt={company.name}
                                                        className="size-11 shrink-0 rounded-lg border border-secondary object-cover"
                                                    />
                                                ) : (
                                                    <span className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-secondary bg-secondary_subtle text-sm font-semibold text-primary">
                                                        {initials || "DN"}
                                                    </span>
                                                )}
                                                <div className="min-w-0 flex-1">
                                                    <h2 className="truncate text-base font-semibold text-primary">
                                                        <Link
                                                            href={`/companies/${company.slug}`}
                                                            className="transition hover:text-brand-secondary"
                                                        >
                                                            {company.name}
                                                        </Link>
                                                    </h2>
                                                    <p className="mt-0.5 flex items-center gap-1 text-xs text-fg-success-secondary">
                                                        <CheckVerified01 className="size-3.5 shrink-0" aria-hidden="true" />
                                                        Đã xác minh
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap gap-1.5">
                                                <Badge size="sm" type="color" color="gray">
                                                    {company.industry}
                                                </Badge>
                                                {company.size && (
                                                    <Badge size="sm" type="color" color="gray">
                                                        {company.size} nhân sự
                                                    </Badge>
                                                )}
                                            </div>

                                            {company.description && (
                                                <p className="line-clamp-2 text-sm leading-relaxed text-secondary">
                                                    {company.description}
                                                </p>
                                            )}

                                            {company.address && (
                                                <p className="flex items-center gap-1.5 text-xs text-tertiary">
                                                    <MarkerPin01 className="size-3.5 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                                    <span className="truncate">{company.address}</span>
                                                </p>
                                            )}
                                        </div>

                                        <div className="flex items-center justify-between gap-2 border-t border-secondary pt-3 text-xs">
                                            <div className="tabular flex items-center gap-3 text-tertiary">
                                                <span>
                                                    <strong className="font-semibold text-primary">{openCount}</strong> bài đang mở
                                                </span>
                                                <span className="inline-flex items-center gap-1">
                                                    <Users01 className="size-3.5 text-fg-quaternary" aria-hidden="true" />
                                                    <strong className="font-semibold text-primary">{hiredCount}</strong> đã tuyển
                                                </span>
                                            </div>
                                            <Link
                                                href={`/companies/${company.slug}`}
                                                className="font-semibold text-brand-secondary hover:text-brand-secondary_hover"
                                            >
                                                Hồ sơ →
                                            </Link>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                        <CursorPagination nextCursor={nextCursor} shown={pageItems.length} />
                    </>
                )}
            </div>
        </div>
    );
}
