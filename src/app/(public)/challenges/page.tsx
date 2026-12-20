import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { SearchLg } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { ChallengeCard } from "@/components/challenge/challenge-card";
import { ChallengeFilters } from "@/components/challenge/challenge-filters";
import type { PublicChallengeCardItem, PublicSkillItem } from "@/components/challenge/types";
import { CursorPagination } from "@/components/shared/cursor-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { db, schema } from "@/lib/db";
import { getActor } from "@/lib/session";
import { publicFilterSchema } from "@/modules/challenge/dto";
import { listPublicChallenges } from "@/modules/challenge/queries";
import type { ChallengeStatus, WorkMode } from "@/modules/common/enums";
import { getSetting } from "@/modules/common/settings";

export async function generateMetadata(): Promise<Metadata> {
    return {
        title: "Danh sách bài toán",
        description: "Khám phá các bài toán tuyển dụng thực tế từ doanh nghiệp đã được nhà trường duyệt trên JobConnect.",
    };
}

type SearchParams = Record<string, string | string[] | undefined>;

function firstStr(val: string | string[] | undefined): string | undefined {
    if (Array.isArray(val)) return val[0];
    return val || undefined;
}

function allStr(val: string | string[] | undefined): string[] | undefined {
    if (!val) return undefined;
    const arr = (Array.isArray(val) ? val : [val]).filter(Boolean);
    return arr.length > 0 ? arr : undefined;
}

export default async function ChallengesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
    const sp = await searchParams;
    const actor = await getActor();

    const rawFilter = {
        q: firstStr(sp.q),
        field: firstStr(sp.field),
        skillIds: allStr(sp.skillId),
        workMode: firstStr(sp.workMode),
        location: firstStr(sp.location),
        benefitMin: firstStr(sp.benefitMin),
        deadlineBefore: firstStr(sp.deadlineBefore),
        maxHours: firstStr(sp.maxHours),
        minFit: firstStr(sp.minFit),
        sort: firstStr(sp.sort) ?? "newest",
        cursor: firstStr(sp.cursor),
        limit: 12,
    };

    const parsed = publicFilterSchema.safeParse(rawFilter);

    const [fieldRows, skillRows, matchEnabled, studentRow] = await Promise.all([
        db
            .selectDistinct({ field: schema.challenges.field })
            .from(schema.challenges)
            .where(eq(schema.challenges.status, "OPEN"))
            .orderBy(asc(schema.challenges.field)),
        db
            .select({ id: schema.skills.id, name: schema.skills.name, category: schema.skills.category })
            .from(schema.skills)
            .orderBy(asc(schema.skills.name)),
        getSetting("match.enabled"),
        actor?.studentId
            ? db
                  .select({ aiScoreVisible: schema.studentProfiles.aiScoreVisible })
                  .from(schema.studentProfiles)
                  .where(eq(schema.studentProfiles.id, actor.studentId))
                  .limit(1)
            : Promise.resolve([]),
    ]);

    const fields = fieldRows.map((r) => r.field).filter(Boolean);
    const isStudent = actor?.role === "STUDENT" && Boolean(actor.studentId);
    const aiVisible = matchEnabled && (studentRow[0]?.aiScoreVisible ?? true);

    if (!parsed.success) {
        return (
            <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
                <ErrorState
                    title="Tham số lọc không hợp lệ"
                    message="Một số điều kiện lọc trên đường dẫn không đúng định dạng. Hãy đặt lại bộ lọc để xem danh sách bài toán."
                />
                <div className="flex justify-center">
                    <Button href="/challenges" color="secondary" size="md">
                        Đặt lại bộ lọc
                    </Button>
                </div>
            </div>
        );
    }

    let pageData: { items: Record<string, unknown>[]; nextCursor: string | null };
    try {
        pageData = await listPublicChallenges(parsed.data, actor);
    } catch {
        return (
            <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
                <ErrorState
                    title="Không tải được danh sách bài toán"
                    message="Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau."
                />
            </div>
        );
    }

    const items: PublicChallengeCardItem[] = pageData.items.map((raw) => ({
        id: String(raw.id),
        companyId: String(raw.companyId),
        status: raw.status as ChallengeStatus,
        title: String(raw.title),
        summary: String(raw.summary ?? ""),
        field: String(raw.field ?? ""),
        position: String(raw.position ?? ""),
        workMode: raw.workMode as WorkMode,
        location: String(raw.location ?? ""),
        benefitType: String(raw.benefitType ?? ""),
        benefitMin: raw.benefitMin != null ? Number(raw.benefitMin) : null,
        benefitMax: raw.benefitMax != null ? Number(raw.benefitMax) : null,
        estimatedHours: Number(raw.estimatedHours ?? 0),
        candidateSlots: Number(raw.candidateSlots ?? 0),
        positions: Number(raw.positions ?? 0),
        applyDeadline: raw.applyDeadline ? new Date(raw.applyDeadline as string | Date).toISOString() : null,
        submitDeadline: raw.submitDeadline ? new Date(raw.submitDeadline as string | Date).toISOString() : null,
        createdAt: new Date(raw.createdAt as string | Date).toISOString(),
        companyName: String(raw.companyName ?? ""),
        companySlug: String(raw.companySlug ?? ""),
        companyLogoUrl: raw.companyLogoUrl ? String(raw.companyLogoUrl) : null,
        fitScore: raw.fitScore != null ? Number(raw.fitScore) : null,
        skills: (raw.skills as PublicSkillItem[]) ?? [],
        applicationsCount: Number(raw.applicationsCount ?? 0),
        bookmarked: Boolean(raw.bookmarked),
    }));

    return (
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-6">
                <header className="flex flex-col gap-1.5">
                    <h1 className="text-2xl font-semibold tracking-tight text-primary sm:text-3xl">
                        Bài toán đang mở nhận đơn
                    </h1>
                    <p className="max-w-2xl text-sm text-secondary">
                        Tất cả bài toán đều đã được nhà trường duyệt về khối lượng, tiêu chí chấm điểm và điều khoản sở hữu bài làm.
                    </p>
                </header>

                <ChallengeFilters
                    fields={fields}
                    skills={skillRows}
                    isStudent={isStudent}
                    aiEnabled={aiVisible}
                />

                {items.length === 0 ? (
                    <div className="rounded-xl border border-secondary bg-primary">
                        <EmptyState
                            icon={SearchLg}
                            title="Không tìm thấy bài toán phù hợp"
                            description="Thử nới lỏng bộ lọc hoặc tìm bằng từ khóa khác."
                            action={
                                <Button href="/challenges" color="secondary" size="sm">
                                    Xóa bộ lọc
                                </Button>
                            }
                        />
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                            {items.map((item) => (
                                <ChallengeCard
                                    key={item.id}
                                    item={item}
                                    isStudent={isStudent}
                                    canBookmark={actor !== null}
                                    aiStatus={!aiVisible ? "disabled" : item.fitScore !== null ? "ready" : "computing"}
                                />
                            ))}
                        </div>
                        <CursorPagination nextCursor={pageData.nextCursor} shown={items.length} />
                    </>
                )}
            </div>
        </div>
    );
}
