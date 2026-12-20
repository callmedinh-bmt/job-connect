import { AppError } from "@/modules/common/errors";
import { requirePageActor } from "@/lib/session";
import { USER_STATUS } from "@/modules/common/enums";
import { getQueueStatus, getSettings, listFaculties, listMajors, listSkills, listStaff, queryAuditLogs } from "@/modules/school/queries";
import { PageHeader } from "@/components/shared/page-header";
import { SectionTabs } from "@/components/school/monitoring/section-tabs";
import { AuditPanel, type AuditRow } from "@/components/school/admin/audit-panel";
import { CatalogManager } from "@/components/school/admin/catalog-manager";
import { QueuePanel, type QueueData } from "@/components/school/admin/queue-panel";
import { SettingsPanel } from "@/components/school/admin/settings-panel";
import { StaffPanel, type StaffRow } from "@/components/school/admin/staff-panel";

const TABS = [
    { id: "faculties", label: "Khoa" },
    { id: "majors", label: "Ngành" },
    { id: "skills", label: "Kỹ năng" },
    { id: "settings", label: "Cài đặt hệ thống" },
    { id: "staff", label: "Tài khoản cán bộ" },
    { id: "audit", label: "Nhật ký thao tác" },
    { id: "queue", label: "Hàng đợi" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface PageProps {
    searchParams: Promise<{
        tab?: string;
        q?: string;
        status?: string;
        cursor?: string;
        action?: string;
        entityType?: string;
        actorId?: string;
        createdFrom?: string;
        createdTo?: string;
    }>;
}

const json = (v: unknown): string | null => (v === null || v === undefined ? null : JSON.stringify(v, null, 2));

/** Ngày lọc là ngày theo giờ Việt Nam: từ 00:00 đến 23:59:59 cùng ngày. */
const dayStart = (d: string | undefined) => (d && DATE_RE.test(d) ? new Date(`${d}T00:00:00+07:00`) : undefined);
const dayEnd = (d: string | undefined) => (d && DATE_RE.test(d) ? new Date(`${d}T23:59:59.999+07:00`) : undefined);

async function renderTab(tab: TabId, sp: Awaited<PageProps["searchParams"]>, actor: Awaited<ReturnType<typeof requirePageActor>>) {
    const q = sp.q?.trim() || undefined;
    const cursor = sp.cursor || undefined;

    if (tab === "faculties") {
        const faculties = await listFaculties(actor);
        return (
            <CatalogManager
                entityLabel="khoa"
                endpoint="/api/v1/school/catalog/faculties"
                fields={[
                    { key: "name", label: "Tên khoa", kind: "text", required: true, placeholder: "Công nghệ thông tin" },
                    { key: "code", label: "Mã khoa", kind: "text", required: true, placeholder: "CNTT" },
                ]}
                extraColumns={[{ key: "majorsCount", label: "Số ngành" }, { key: "studentsCount", label: "Số sinh viên" }]}
                rows={faculties.map((f) => ({ id: f.id, name: f.name, code: f.code, majorsCount: f.majorsCount, studentsCount: f.studentsCount }))}
            />
        );
    }
    if (tab === "majors") {
        const [majors, faculties] = await Promise.all([listMajors(actor), listFaculties(actor)]);
        return (
            <CatalogManager
                entityLabel="ngành"
                endpoint="/api/v1/school/catalog/majors"
                fields={[
                    { key: "facultyId", label: "Khoa", kind: "select", required: true, options: faculties.map((f) => ({ label: f.name, value: f.id })) },
                    { key: "name", label: "Tên ngành", kind: "text", required: true, placeholder: "Kỹ thuật phần mềm" },
                    { key: "code", label: "Mã ngành", kind: "text", required: true, placeholder: "KTPM" },
                ]}
                extraColumns={[{ key: "studentsCount", label: "Số sinh viên" }]}
                rows={majors.map((m) => ({ id: m.id, facultyId: m.facultyId, name: m.name, code: m.code, studentsCount: m.studentsCount }))}
            />
        );
    }
    if (tab === "skills") {
        const page = await listSkills(actor, { q, cursor, limit: 30 });
        return (
            <CatalogManager
                entityLabel="kỹ năng"
                endpoint="/api/v1/school/catalog/skills"
                searchable
                nextCursor={page.nextCursor}
                fields={[
                    { key: "name", label: "Tên kỹ năng", kind: "text", required: true, placeholder: "React" },
                    { key: "category", label: "Nhóm", kind: "text", placeholder: "Lập trình (mặc định: Khác)" },
                    { key: "slug", label: "Mã định danh", kind: "text", placeholder: "Tự tạo từ tên" },
                ]}
                rows={page.items.map((raw) => {
                    const s = raw as { id: string; name: string; category: string; slug: string };
                    return { id: s.id, name: s.name, category: s.category, slug: s.slug };
                })}
            />
        );
    }
    if (tab === "settings") {
        return <SettingsPanel settings={await getSettings(actor)} />;
    }
    if (tab === "staff") {
        const status = USER_STATUS.find((s) => s === sp.status);
        const page = await listStaff(actor, { q, status, cursor, limit: 20 });
        const rows: StaffRow[] = page.items.map((raw) => {
            const r = raw as { id: string; name: string; email: string; status: "ACTIVE" | "LOCKED"; lastLoginAt: Date | null; createdAt: Date };
            return { id: r.id, name: r.name, email: r.email, status: r.status, lastLoginAt: r.lastLoginAt ? r.lastLoginAt.toISOString() : null, createdAt: r.createdAt.toISOString() };
        });
        return <StaffPanel rows={rows} nextCursor={page.nextCursor} currentUserId={actor.id} />;
    }
    if (tab === "audit") {
        const actorId = sp.actorId && UUID_RE.test(sp.actorId) ? sp.actorId : undefined;
        const action = sp.action?.trim() || undefined;
        const entityType = sp.entityType?.trim() || undefined;
        const from = dayStart(sp.createdFrom);
        const to = dayEnd(sp.createdTo);
        const page = await queryAuditLogs(actor, { actorId, action, entityType, from, to, cursor, limit: 25 });
        const rows: AuditRow[] = page.items.map((raw) => {
            const r = raw as {
                id: string; actorId: string | null; actorName: string | null; actorEmail: string | null;
                actorRole: AuditRow["actorRole"]; action: string; entityType: string; entityId: string;
                before: unknown; after: unknown; requestId: string | null; createdAt: Date;
            };
            return {
                id: r.id, actorId: r.actorId, actorName: r.actorName, actorEmail: r.actorEmail, actorRole: r.actorRole,
                action: r.action, entityType: r.entityType, entityId: r.entityId,
                before: json(r.before), after: json(r.after), requestId: r.requestId, createdAt: r.createdAt.toISOString(),
            };
        });
        const exportParams: Record<string, unknown> = {};
        if (action) exportParams.action = action;
        if (entityType) exportParams.entityType = entityType;
        if (from) exportParams.from = from.toISOString();
        if (to) exportParams.to = to.toISOString();
        return <AuditPanel rows={rows} nextCursor={page.nextCursor} actorId={actorId} exportParams={exportParams} />;
    }

    let queue: QueueData | null = null;
    try {
        const raw = await getQueueStatus(actor);
        queue = {
            counts: {
                waiting: raw.counts.waiting ?? 0,
                active: raw.counts.active ?? 0,
                delayed: raw.counts.delayed ?? 0,
                failed: raw.counts.failed ?? 0,
                completed: raw.counts.completed ?? 0,
            },
            failed: raw.failed.map((f) => ({
                id: String(f.id ?? "—"),
                name: f.name,
                failedReason: f.failedReason,
                attemptsMade: f.attemptsMade,
                failedAt: f.finishedOn ? new Date(f.finishedOn).toISOString() : null,
                data: JSON.stringify(f.data, null, 2),
            })),
        };
    } catch (err) {
        if (!(err instanceof AppError)) throw err;
    }
    return <QueuePanel queue={queue} />;
}

export default async function SchoolAdminPage({ searchParams }: PageProps) {
    const [actor, sp] = await Promise.all([requirePageActor("SCHOOL"), searchParams]);
    const tab: TabId = TABS.find((t) => t.id === sp.tab)?.id ?? "faculties";

    return (
        <div className="flex flex-col gap-6">
            <PageHeader title="Quản trị" description="Danh mục khoa, ngành, kỹ năng; cài đặt hệ thống; tài khoản cán bộ; nhật ký thao tác và hàng đợi công việc nền." />
            <SectionTabs label="Mục quản trị" basePath="/school/admin" param="tab" active={tab} tabs={[...TABS]} />
            {await renderTab(tab, sp, actor)}
        </div>
    );
}
