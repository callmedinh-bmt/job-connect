import { requirePageActor } from "@/lib/session";
import { USER_STATUS } from "@/modules/common/enums";
import { listFaculties, listMajors, listStudents } from "@/modules/school/queries";
import { StudentsView, type StudentRowItem } from "@/components/school/students/students-view";

type UserStatus = (typeof USER_STATUS)[number];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PageProps {
    searchParams: Promise<{
        q?: string;
        facultyId?: string;
        majorId?: string;
        verified?: string;
        status?: string;
        cursor?: string;
    }>;
}

export default async function SchoolStudentsPage({ searchParams }: PageProps) {
    const [actor, sp] = await Promise.all([requirePageActor("SCHOOL"), searchParams]);

    const facultyId = sp.facultyId && UUID_RE.test(sp.facultyId) ? sp.facultyId : undefined;
    const majorId = sp.majorId && UUID_RE.test(sp.majorId) ? sp.majorId : undefined;
    const verified = sp.verified === "true" ? true : sp.verified === "false" ? false : undefined;
    const status = USER_STATUS.includes(sp.status as UserStatus) ? (sp.status as UserStatus) : undefined;
    const q = sp.q?.trim() || undefined;

    const [page, faculties, majors] = await Promise.all([
        listStudents(actor, {
            q,
            facultyId,
            majorId,
            verified,
            status,
            cursor: sp.cursor || undefined,
            limit: 20,
        }),
        listFaculties(actor),
        listMajors(actor),
    ]);

    const items: StudentRowItem[] = page.items.map((raw) => {
        const r = raw as {
            id: string;
            userId: string;
            name: string;
            email: string;
            userStatus: "ACTIVE" | "LOCKED" | "PENDING_VERIFY";
            studentCode: string | null;
            facultyName: string | null;
            majorName: string | null;
            yearOfStudy: number | null;
            completeness: number;
            verifiedAt: Date | null;
            createdAt: Date;
        };
        return {
            id: r.id,
            userId: r.userId,
            name: r.name,
            email: r.email,
            userStatus: r.userStatus,
            studentCode: r.studentCode,
            facultyName: r.facultyName,
            majorName: r.majorName,
            yearOfStudy: r.yearOfStudy,
            completeness: r.completeness,
            verifiedAt: r.verifiedAt ? r.verifiedAt.toISOString() : null,
            createdAt: r.createdAt.toISOString(),
        };
    });

    const exportParams: Record<string, unknown> = {};
    if (facultyId) exportParams.facultyId = facultyId;
    if (majorId) exportParams.majorId = majorId;
    if (verified !== undefined) exportParams.verified = verified;
    if (status) exportParams.status = status;
    if (q) exportParams.q = q;

    return (
        <StudentsView
            items={items}
            nextCursor={page.nextCursor}
            faculties={faculties.map((f) => ({ id: f.id, name: f.name }))}
            majors={majors.map((m) => ({ id: m.id, facultyId: m.facultyId, name: m.name }))}
            exportParams={exportParams}
        />
    );
}
