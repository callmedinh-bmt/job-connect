import type { Metadata } from "next";
import { and, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { Plus } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { CompanyChallengesTable } from "@/components/company-challenge/company-challenges-table";
import type { CompanyChallengeRow } from "@/components/company-challenge/types";
import { CursorPagination } from "@/components/shared/cursor-pagination";
import { FilterBar, type FilterField } from "@/components/shared/filter-bar";
import { ForbiddenState } from "@/components/shared/forbidden-state";
import { PageHeader } from "@/components/shared/page-header";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { CHALLENGE_STATUS, type ChallengeStatus, type WorkMode } from "@/modules/common/enums";
import { AppError } from "@/modules/common/errors";
import { CHALLENGE_STATUS_LABEL } from "@/modules/common/labels";
import { listCompanyChallenges } from "@/modules/report/queries";

export const metadata: Metadata = {
    title: "Bài toán tuyển dụng | Doanh nghiệp",
};

interface PageProps {
    searchParams: Promise<{
        q?: string;
        status?: string;
        cursor?: string;
    }>;
}

const FILTER_FIELDS: FilterField[] = [
    {
        type: "search",
        name: "q",
        label: "Tìm kiếm bài toán",
        placeholder: "Nhập tiêu đề bài toán...",
    },
    {
        type: "select",
        name: "status",
        label: "Trạng thái",
        options: CHALLENGE_STATUS.map((st) => ({
            label: CHALLENGE_STATUS_LABEL[st].label,
            value: st,
        })),
    },
];

export default async function CompanyChallengesPage({ searchParams }: PageProps) {
    const [actor, sp] = await Promise.all([requirePageActor("COMPANY"), searchParams]);

    if (actor.memberships.length === 0) {
        return (
            <ForbiddenState
                requiredRole="Doanh nghiệp"
                message="Tài khoản của bạn chưa được gắn với doanh nghiệp nào."
                homeHref="/company"
            />
        );
    }

    const canWrite = actor.memberships.some((m) => m.role === "OWNER" || m.role === "RECRUITER");
    const statusFilter = CHALLENGE_STATUS.includes(sp.status as ChallengeStatus)
        ? (sp.status as ChallengeStatus)
        : undefined;
    const qFilter = sp.q?.trim() || undefined;
    const cursorFilter = sp.cursor?.trim() || undefined;

    let pageData: { items: Record<string, unknown>[]; nextCursor: string | null };
    try {
        pageData = await listCompanyChallenges(actor, {
            status: statusFilter,
            q: qFilter,
            cursor: cursorFilter,
            limit: 20,
        });
    } catch (err) {
        if (err instanceof AppError && err.code === "FORBIDDEN") {
            return <ForbiddenState message={err.message} homeHref="/company" />;
        }
        throw err;
    }

    const challengeIds = pageData.items.map((item) => String(item.id));

    // Nạp thêm số suất đã chọn và số bài chờ chấm theo lô
    const extraCounts =
        challengeIds.length > 0
            ? await db
                  .select({
                      challengeId: schema.applications.challengeId,
                      shortlistedCount: sql<number>`count(*) FILTER (WHERE ${isNotNull(schema.applications.shortlistedAt)} AND ${ne(schema.applications.status, "WITHDRAWN")})::int`,
                      pendingGradingCount: sql<number>`count(*) FILTER (WHERE ${schema.applications.status} = 'SUBMITTED')::int`,
                  })
                  .from(schema.applications)
                  .where(and(inArray(schema.applications.challengeId, challengeIds)))
                  .groupBy(schema.applications.challengeId)
            : [];

    const extraMap = new Map(extraCounts.map((r) => [r.challengeId, r]));

    const rows: CompanyChallengeRow[] = pageData.items.map((item) => {
        const id = String(item.id);
        const extra = extraMap.get(id);
        return {
            id,
            title: String(item.title ?? ""),
            status: item.status as ChallengeStatus,
            field: String(item.field ?? ""),
            workMode: item.workMode as WorkMode,
            estimatedHours: Number(item.estimatedHours ?? 0),
            candidateSlots: Number(item.candidateSlots ?? 0),
            positions: Number(item.positions ?? 0),
            applyDeadline: item.applyDeadline ? new Date(item.applyDeadline as string | Date).toISOString() : null,
            submitDeadline: item.submitDeadline ? new Date(item.submitDeadline as string | Date).toISOString() : null,
            resultsDueAt: item.resultsDueAt ? new Date(item.resultsDueAt as string | Date).toISOString() : null,
            resultsPublishedAt: item.resultsPublishedAt
                ? new Date(item.resultsPublishedAt as string | Date).toISOString()
                : null,
            createdAt: new Date(item.createdAt as string | Date).toISOString(),
            applicationsCount: Number(item.applicationsCount ?? 0),
            shortlistedCount: extra?.shortlistedCount ?? 0,
            pendingGradingCount: extra?.pendingGradingCount ?? 0,
        };
    });

    const hasActiveFilter = Boolean(statusFilter || qFilter);

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Bài toán tuyển dụng"
                description="Quản lý danh sách bài toán, theo dõi tiến độ ứng tuyển, chấm bài và thực hiện thao tác nhanh."
                actions={
                    canWrite ? (
                        <Button href="/company/challenges/new" color="primary" size="md" iconLeading={<Plus data-icon className="size-4" />}>
                            Tạo bài toán
                        </Button>
                    ) : undefined
                }
            />

            <FilterBar fields={FILTER_FIELDS} saveKey="company-challenges" />

            <CompanyChallengesTable rows={rows} canWrite={canWrite} hasActiveFilter={hasActiveFilter} />

            <CursorPagination nextCursor={pageData.nextCursor} shown={rows.length} />
        </div>
    );
}
