import { Suspense } from "react";
import type { Metadata } from "next";
import { FaqSection } from "@/components/marketing/home/faq-section";
import { HeroSection } from "@/components/marketing/home/hero-section";
import { HomeContentSkeleton, HomeErrorFallback } from "@/components/marketing/home/home-error-fallback";
import { OpenChallengesSection } from "@/components/marketing/home/open-challenges-section";
import { ProcessSection } from "@/components/marketing/home/process-section";
import { RoleBenefitsSection } from "@/components/marketing/home/role-benefits-section";
import { RubricCommitmentsSection } from "@/components/marketing/home/rubric-commitments-section";
import { VerifiedCompaniesSection } from "@/components/marketing/home/verified-companies-section";
import { brand } from "@/config/brand";
import { formatNumber } from "@/lib/datetime";
import { getActor, homeFor, type Actor } from "@/lib/session";
import { getHomeData, type HomeDataResult, type HomeStats } from "./home-data";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
    title: `${brand.name} — Kết nối sinh viên PTIT với doanh nghiệp qua bài toán thực tế`,
    description:
        "Tuyển dụng sinh viên PTIT qua bài toán thực tế của doanh nghiệp. Bảng tiêu chí chấm minh bạch, quyền sở hữu bài làm thuộc sinh viên theo mặc định.",
};

const STAT_ITEMS: { key: keyof HomeStats; label: string }[] = [
    { key: "openChallenges", label: "Bài toán đang mở" },
    { key: "verifiedCompanies", label: "Doanh nghiệp đã xác minh" },
    { key: "students", label: "Sinh viên PTIT tham gia" },
    { key: "hiredStudents", label: "Sinh viên đã được tuyển" },
];

function HeroStatsSkeleton() {
    return (
        <dl
            aria-busy="true"
            aria-label="Đang tải số liệu hệ thống"
            className="mt-12 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-secondary/80 pt-8 sm:grid-cols-4 lg:mt-16"
        >
            {STAT_ITEMS.map((item) => (
                <div key={item.key} className="min-w-0">
                    <dt className="text-xs font-medium text-tertiary sm:text-sm">{item.label}</dt>
                    <dd className="mt-2 h-8 w-16 animate-pulse rounded-md bg-tertiary" />
                </div>
            ))}
        </dl>
    );
}

async function HeroStatsBar({ dataPromise }: { dataPromise: Promise<HomeDataResult> }) {
    const result = await dataPromise;
    const stats = result.ok ? result.data.stats : null;

    return (
        <dl className="mt-12 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-secondary/80 pt-8 sm:grid-cols-4 lg:mt-16">
            {STAT_ITEMS.map((item) => (
                <div key={item.key} className="min-w-0">
                    <dt className="text-xs font-medium text-tertiary sm:text-sm">{item.label}</dt>
                    <dd className="tabular mt-1 text-display-xs font-semibold text-primary sm:text-display-sm">
                        {stats ? formatNumber(stats[item.key]) : "—"}
                    </dd>
                </div>
            ))}
        </dl>
    );
}

async function HomeLiveSections({ dataPromise }: { dataPromise: Promise<HomeDataResult> }) {
    const result = await dataPromise;

    if (!result.ok) {
        return <HomeErrorFallback message={result.message} />;
    }

    return (
        <>
            <OpenChallengesSection challenges={result.data.openChallenges} />
            <VerifiedCompaniesSection companies={result.data.verifiedCompanies} />
        </>
    );
}

export default async function HomePage() {
    let actor: Actor | null = null;
    try {
        actor = await getActor();
    } catch {
        actor = null;
    }

    const dataPromise = getHomeData(actor);
    const isAuthenticated = Boolean(actor);
    const dashboardHref = actor ? homeFor(actor.role) : undefined;

    return (
        <div className="overflow-x-clip">
            <HeroSection
                isAuthenticated={isAuthenticated}
                dashboardHref={dashboardHref}
                statsSlot={
                    <Suspense fallback={<HeroStatsSkeleton />}>
                        <HeroStatsBar dataPromise={dataPromise} />
                    </Suspense>
                }
            />

            <ProcessSection />

            <RoleBenefitsSection />

            <Suspense fallback={<HomeContentSkeleton />}>
                <HomeLiveSections dataPromise={dataPromise} />
            </Suspense>

            <RubricCommitmentsSection />

            <FaqSection isAuthenticated={isAuthenticated} dashboardHref={dashboardHref} />
        </div>
    );
}
