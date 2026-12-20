import { requirePageActor } from "@/lib/session";
import { schoolReport } from "@/modules/report/queries";
import { listCompanies, listFaculties, listMajors } from "@/modules/school/queries";
import { ReportsView, type TermOption } from "@/components/school/reports/reports-view";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TERM_RE = /^(\d{4})(?:-([123]))?$/;
const YEARS_BACK = 2;

interface PageProps {
    searchParams: Promise<{ term?: string; facultyId?: string; majorId?: string; companyId?: string }>;
}

/** Khoảng ngày của học kỳ, trùng quy ước của báo cáo: kỳ 1 là tháng 1-4, kỳ 2 là 5-8, kỳ 3 là 9-12. */
function termRange(term: string): { from: string; to: string } | null {
    const m = TERM_RE.exec(term);
    if (!m) return null;
    const year = Number(m[1]);
    if (!m[2]) return { from: new Date(Date.UTC(year, 0, 1)).toISOString(), to: new Date(Date.UTC(year + 1, 0, 1) - 1).toISOString() };
    const start = (Number(m[2]) - 1) * 4;
    return { from: new Date(Date.UTC(year, start, 1)).toISOString(), to: new Date(Date.UTC(year, start + 4, 1) - 1).toISOString() };
}

function termOptions(): TermOption[] {
    const thisYear = new Date().getFullYear();
    const options: TermOption[] = [];
    for (let y = thisYear; y >= thisYear - YEARS_BACK; y--) {
        options.push({ value: String(y), label: `Cả năm ${y}` });
        options.push({ value: `${y}-1`, label: `Kỳ 1 (tháng 1-4) năm ${y}` });
        options.push({ value: `${y}-2`, label: `Kỳ 2 (tháng 5-8) năm ${y}` });
        options.push({ value: `${y}-3`, label: `Kỳ 3 (tháng 9-12) năm ${y}` });
    }
    return options;
}

export default async function SchoolReportsPage({ searchParams }: PageProps) {
    const [actor, sp] = await Promise.all([requirePageActor("SCHOOL"), searchParams]);
    const term = sp.term && TERM_RE.test(sp.term) ? sp.term : undefined;
    const facultyId = sp.facultyId && UUID_RE.test(sp.facultyId) ? sp.facultyId : undefined;
    const majorId = sp.majorId && UUID_RE.test(sp.majorId) ? sp.majorId : undefined;
    const companyId = sp.companyId && UUID_RE.test(sp.companyId) ? sp.companyId : undefined;

    const [report, faculties, majors, companies] = await Promise.all([
        schoolReport(actor, { term, facultyId, majorId, companyId }),
        listFaculties(actor),
        listMajors(actor),
        listCompanies(actor, { status: "VERIFIED", limit: 100 }),
    ]);

    const range = term ? termRange(term) : null;

    return (
        <ReportsView
            report={report}
            terms={termOptions()}
            faculties={faculties.map((f) => ({ id: f.id, name: f.name }))}
            majors={majors.map((m) => ({ id: m.id, name: m.name }))}
            companies={companies.items.map((c) => ({ id: String(c.id), name: String(c.name) }))}
            exportParams={range ?? {}}
        />
    );
}
