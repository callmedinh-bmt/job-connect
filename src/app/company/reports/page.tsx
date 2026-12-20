import { requirePageActor } from "@/lib/session";
import { AppError } from "@/modules/common/errors";
import { companyReport } from "@/modules/report/queries";
import {
    CompanyReportsView,
    type CompanyReportData,
} from "@/components/company/reports/company-reports-view";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDateParam(raw: string | undefined, endOfDay: boolean): Date | undefined {
    if (!raw || !DATE_RE.test(raw)) return undefined;
    const d = new Date(`${raw}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}+07:00`);
    return Number.isNaN(d.getTime()) ? undefined : d;
}

function toVnDateString(d: Date): string {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Ho_Chi_Minh",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(d);
}

export default async function CompanyReportsPage({
    searchParams,
}: {
    searchParams: Promise<{ from?: string; to?: string }>;
}) {
    const [actor, sp] = await Promise.all([requirePageActor("COMPANY"), searchParams]);

    const fromDate = parseDateParam(sp.from, false);
    const toDate = parseDateParam(sp.to, true);

    const now = new Date();
    const defaultTo = toVnDateString(now);
    const defaultFrom = toVnDateString(new Date(now.getTime() - 90 * 86_400_000));

    let data: CompanyReportData | null = null;
    let rangeError: string | null = null;

    try {
        const report = await companyReport(actor, {
            ...(fromDate ? { from: fromDate } : {}),
            ...(toDate ? { to: toDate } : {}),
        });
        data = {
            period: {
                from: report.period.from.toISOString(),
                to: report.period.to.toISOString(),
            },
            hiringTime: report.hiringTime,
            stageConversion: report.stageConversion,
            scoreDistribution: report.scoreDistribution,
            avgScore: report.avgScore,
            totalGraded: report.totalGraded,
        };
    } catch (err) {
        rangeError = err instanceof AppError ? err.message : "Không thể tải báo cáo cho khoảng ngày đã chọn.";
    }

    return (
        <CompanyReportsView
            data={data}
            initialFrom={sp.from && DATE_RE.test(sp.from) ? sp.from : data ? toVnDateString(new Date(data.period.from)) : defaultFrom}
            initialTo={sp.to && DATE_RE.test(sp.to) ? sp.to : data ? toVnDateString(new Date(data.period.to)) : defaultTo}
            rangeError={rangeError}
        />
    );
}
