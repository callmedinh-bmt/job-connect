import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, sql, type SQL } from "drizzle-orm";
import ExcelJS from "exceljs";
import { z } from "zod";
import { formatDateTime } from "@/lib/datetime";
import { db, schema } from "@/lib/db";
import type { Actor } from "@/lib/session";
import { COMPANY_STATUS, type CompanyStatus } from "@/modules/common/enums";
import { AppError } from "@/modules/common/errors";
import { APPLICATION_STATUS_LABEL, COMPANY_STATUS_LABEL } from "@/modules/common/labels";

export const EXPORT_KINDS = ["applicants", "ranking", "students", "companies", "audit", "report-term"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

const uuidSchema = z.string().uuid();
const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const AUDIT_EXPORT_LIMIT = 10_000;

/** Chống công thức độc hại (CSV/Excel formula injection): thêm dấu nháy đơn nếu ô văn bản bắt đầu bằng = + - @. */
export function sanitizeExcelCell(value: unknown): unknown {
    if (typeof value !== "string") return value;
    return FORMULA_PREFIX.test(value) ? `'${value}` : value;
}

function addSanitizedRow(sheet: ExcelJS.Worksheet, values: unknown[]): void {
    sheet.addRow(values.map(sanitizeExcelCell));
}

function setupSheet(workbook: ExcelJS.Workbook, name: string, headers: string[]): ExcelJS.Worksheet {
    const sheet = workbook.addWorksheet(name);
    const headerRow = sheet.addRow(headers.map(sanitizeExcelCell));
    headerRow.font = { bold: true };
    sheet.columns = headers.map((h) => ({ width: Math.max(16, h.length + 4) }));
    return sheet;
}

function parseOptionalDate(val: unknown): Date | null {
    if (typeof val !== "string" || !val.trim()) return null;
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
}

async function resolveChallengeForExport(actor: Actor, params: Record<string, unknown>) {
    if (actor.role === "STUDENT") {
        throw new AppError("FORBIDDEN", "Bạn không có quyền xuất dữ liệu này");
    }
    const parsedId = uuidSchema.safeParse(params.challengeId);
    if (!parsedId.success) {
        throw new AppError("VALIDATION", "Thiếu hoặc sai định dạng challengeId", { challengeId: "UUID không hợp lệ" });
    }
    const [challenge] = await db
        .select({
            id: schema.challenges.id,
            companyId: schema.challenges.companyId,
            title: schema.challenges.title,
            gpaFilterEnabled: schema.challenges.gpaFilterEnabled,
        })
        .from(schema.challenges)
        .where(eq(schema.challenges.id, parsedId.data))
        .limit(1);

    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    if (actor.role === "COMPANY" && !actor.memberships.some((m) => m.companyId === challenge.companyId)) {
        throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    }
    return challenge;
}

/** Kiểm tra quyền xuất Excel trước khi tạo export_jobs và khi worker thực thi. */
export async function assertExportAccess(
    actor: Actor,
    kind: ExportKind,
    params: Record<string, unknown>,
): Promise<void> {
    if (kind === "applicants" || kind === "ranking") {
        await resolveChallengeForExport(actor, params);
        return;
    }
    if (actor.role !== "SCHOOL") {
        throw new AppError("FORBIDDEN", "Chỉ cán bộ nhà trường mới được xuất báo cáo này");
    }
}

async function buildApplicantsSheet(workbook: ExcelJS.Workbook, actor: Actor, params: Record<string, unknown>) {
    const challenge = await resolveChallengeForExport(actor, params);
    const whereConds: SQL[] = [eq(schema.applications.challengeId, challenge.id)];
    if (actor.role === "COMPANY") whereConds.push(isNull(schema.applications.purgedAt));

    const rows = await db
        .select({
            applicationId: schema.applications.id,
            studentId: schema.applications.studentId,
            status: schema.applications.status,
            appliedAt: schema.applications.appliedAt,
            studentName: schema.users.name,
            gpa: schema.studentProfiles.gpa,
            aiScoreVisible: schema.studentProfiles.aiScoreVisible,
            majorName: schema.majors.name,
            resultTotal: schema.results.total,
        })
        .from(schema.applications)
        .innerJoin(schema.studentProfiles, eq(schema.applications.studentId, schema.studentProfiles.id))
        .innerJoin(schema.users, eq(schema.studentProfiles.userId, schema.users.id))
        .leftJoin(schema.majors, eq(schema.studentProfiles.majorId, schema.majors.id))
        .leftJoin(schema.results, eq(schema.results.applicationId, schema.applications.id))
        .where(and(...whereConds))
        .orderBy(desc(schema.applications.appliedAt));

    const matchRows = rows.length
        ? await db
              .select({
                  studentId: schema.matchScores.studentId,
                  kind: schema.matchScores.kind,
                  fitScore: schema.matchScores.fitScore,
                  potentialScore: schema.matchScores.potentialScore,
              })
              .from(schema.matchScores)
              .where(
                  and(
                      eq(schema.matchScores.challengeId, challenge.id),
                      inArray(schema.matchScores.studentId, rows.map((r) => r.studentId)),
                  ),
              )
        : [];

    const scoreByStudent = new Map<string, { fit: number; potential: number | null }>();
    for (const m of matchRows) {
        if (m.kind === "SNAPSHOT" || !scoreByStudent.has(m.studentId)) {
            scoreByStudent.set(m.studentId, { fit: m.fitScore, potential: m.potentialScore });
        }
    }

    const headers = [
        "Họ tên",
        "Ngành",
        ...(challenge.gpaFilterEnabled ? ["GPA"] : []),
        "% phù hợp",
        "Điểm tiềm năng",
        "Điểm bài làm",
        "Trạng thái",
        "Thời gian nộp đơn",
    ];
    const sheet = setupSheet(workbook, "Ứng viên", headers);

    for (const r of rows) {
        const sc = scoreByStudent.get(r.studentId);
        const fitVal = !r.aiScoreVisible ? "Không dùng điểm AI" : sc ? sc.fit : "Đang tính";
        const potVal = !r.aiScoreVisible ? "Không dùng điểm AI" : sc?.potential ?? "Đang tính";
        const totalVal = r.resultTotal !== null ? Number(r.resultTotal) : "";
        const rowVals: unknown[] = [
            r.studentName,
            r.majorName ?? "",
            ...(challenge.gpaFilterEnabled ? [r.gpa !== null ? Number(r.gpa) : ""] : []),
            fitVal,
            potVal,
            totalVal,
            APPLICATION_STATUS_LABEL[r.status]?.label ?? r.status,
            formatDateTime(r.appliedAt),
        ];
        addSanitizedRow(sheet, rowVals);
    }
}

async function buildRankingSheet(workbook: ExcelJS.Workbook, actor: Actor, params: Record<string, unknown>) {
    const challenge = await resolveChallengeForExport(actor, params);
    const [criteria, rows] = await Promise.all([
        db
            .select({ id: schema.challengeCriteria.id, name: schema.challengeCriteria.name, weight: schema.challengeCriteria.weight })
            .from(schema.challengeCriteria)
            .where(eq(schema.challengeCriteria.challengeId, challenge.id))
            .orderBy(asc(schema.challengeCriteria.position)),
        db
            .select({
                rank: schema.results.rank,
                total: schema.results.total,
                breakdown: schema.results.breakdown,
                studentName: schema.users.name,
                studentCode: schema.studentProfiles.studentCode,
                status: schema.applications.status,
                submittedAt: schema.applications.submittedAt,
            })
            .from(schema.results)
            .innerJoin(schema.applications, eq(schema.results.applicationId, schema.applications.id))
            .innerJoin(schema.studentProfiles, eq(schema.applications.studentId, schema.studentProfiles.id))
            .innerJoin(schema.users, eq(schema.studentProfiles.userId, schema.users.id))
            .where(eq(schema.results.challengeId, challenge.id))
            .orderBy(asc(schema.results.rank), desc(schema.results.total)),
    ]);

    const headers = [
        "Hạng",
        "Họ tên",
        "Mã sinh viên",
        "Tổng điểm",
        ...criteria.map((c) => `${c.name} (${c.weight}%)`),
        "Trạng thái",
        "Thời gian nộp bài",
    ];
    const sheet = setupSheet(workbook, "Bảng xếp hạng", headers);

    for (const r of rows) {
        const byCrit = new Map((r.breakdown ?? []).map((b) => [b.criterionId, b.avg]));
        addSanitizedRow(sheet, [
            r.rank ?? "",
            r.studentName,
            r.studentCode ?? "",
            Number(r.total),
            ...criteria.map((c) => byCrit.get(c.id) ?? ""),
            APPLICATION_STATUS_LABEL[r.status]?.label ?? r.status,
            formatDateTime(r.submittedAt),
        ]);
    }
}

async function buildStudentsSheet(workbook: ExcelJS.Workbook, params: Record<string, unknown>) {
    const conds: SQL[] = [];
    if (typeof params.facultyId === "string" && uuidSchema.safeParse(params.facultyId).success) {
        conds.push(eq(schema.studentProfiles.facultyId, params.facultyId));
    }
    if (typeof params.majorId === "string" && uuidSchema.safeParse(params.majorId).success) {
        conds.push(eq(schema.studentProfiles.majorId, params.majorId));
    }
    if (params.verified === true) conds.push(isNotNull(schema.studentProfiles.verifiedAt));
    if (params.verified === false) conds.push(isNull(schema.studentProfiles.verifiedAt));

    const rows = await db
        .select({
            studentCode: schema.studentProfiles.studentCode,
            name: schema.users.name,
            email: schema.users.email,
            facultyName: schema.faculties.name,
            majorName: schema.majors.name,
            yearOfStudy: schema.studentProfiles.yearOfStudy,
            gpa: schema.studentProfiles.gpa,
            completeness: schema.studentProfiles.completeness,
            verifiedAt: schema.studentProfiles.verifiedAt,
            userStatus: schema.users.status,
            createdAt: schema.studentProfiles.createdAt,
        })
        .from(schema.studentProfiles)
        .innerJoin(schema.users, eq(schema.studentProfiles.userId, schema.users.id))
        .leftJoin(schema.faculties, eq(schema.studentProfiles.facultyId, schema.faculties.id))
        .leftJoin(schema.majors, eq(schema.studentProfiles.majorId, schema.majors.id))
        .where(conds.length ? and(...conds) : undefined)
        .orderBy(desc(schema.studentProfiles.createdAt));

    const sheet = setupSheet(workbook, "Sinh viên", [
        "Mã sinh viên", "Họ tên", "Email", "Khoa", "Ngành", "Năm học", "GPA", "Hoàn thiện (%)", "Xác minh", "Trạng thái", "Ngày tạo",
    ]);
    for (const r of rows) {
        addSanitizedRow(sheet, [
            r.studentCode ?? "", r.name, r.email, r.facultyName ?? "", r.majorName ?? "",
            r.yearOfStudy ?? "", r.gpa !== null ? Number(r.gpa) : "", r.completeness,
            r.verifiedAt ? "Đã xác minh" : "Chưa xác minh",
            r.userStatus === "ACTIVE" ? "Hoạt động" : "Đã khóa",
            formatDateTime(r.createdAt),
        ]);
    }
}

async function buildCompaniesSheet(workbook: ExcelJS.Workbook, params: Record<string, unknown>) {
    const conds: SQL[] = [];
    if (typeof params.status === "string" && (COMPANY_STATUS as readonly string[]).includes(params.status)) {
        conds.push(eq(schema.companies.status, params.status as CompanyStatus));
    }

    const rows = await db
        .select({
            name: schema.companies.name,
            taxCode: schema.companies.taxCode,
            industry: schema.companies.industry,
            size: schema.companies.size,
            address: schema.companies.address,
            website: schema.companies.website,
            status: schema.companies.status,
            verifiedAt: schema.companies.verifiedAt,
            createdAt: schema.companies.createdAt,
        })
        .from(schema.companies)
        .where(conds.length ? and(...conds) : undefined)
        .orderBy(desc(schema.companies.createdAt));

    const sheet = setupSheet(workbook, "Doanh nghiệp", [
        "Tên doanh nghiệp", "Mã số thuế", "Lĩnh vực", "Quy mô", "Địa chỉ", "Website", "Trạng thái", "Ngày xác minh", "Ngày tạo",
    ]);
    for (const r of rows) {
        addSanitizedRow(sheet, [
            r.name, r.taxCode ?? "", r.industry, r.size, r.address, r.website ?? "",
            COMPANY_STATUS_LABEL[r.status]?.label ?? r.status,
            formatDateTime(r.verifiedAt), formatDateTime(r.createdAt),
        ]);
    }
}

async function buildAuditSheet(workbook: ExcelJS.Workbook, params: Record<string, unknown>) {
    const conds: SQL[] = [];
    if (typeof params.action === "string" && params.action.trim()) conds.push(eq(schema.auditLogs.action, params.action.trim()));
    if (typeof params.entityType === "string" && params.entityType.trim()) conds.push(eq(schema.auditLogs.entityType, params.entityType.trim()));
    const fromDate = parseOptionalDate(params.from);
    const toDate = parseOptionalDate(params.to);
    if (fromDate) conds.push(gte(schema.auditLogs.createdAt, fromDate));
    if (toDate) conds.push(lte(schema.auditLogs.createdAt, toDate));

    const rows = await db
        .select({
            createdAt: schema.auditLogs.createdAt,
            action: schema.auditLogs.action,
            entityType: schema.auditLogs.entityType,
            entityId: schema.auditLogs.entityId,
            actorName: schema.users.name,
            requestId: schema.auditLogs.requestId,
        })
        .from(schema.auditLogs)
        .leftJoin(schema.users, eq(schema.auditLogs.actorId, schema.users.id))
        .where(conds.length ? and(...conds) : undefined)
        .orderBy(desc(schema.auditLogs.createdAt))
        .limit(AUDIT_EXPORT_LIMIT);

    const sheet = setupSheet(workbook, "Nhật ký kiểm toán", [
        "Thời gian", "Hành động", "Đối tượng", "Mã đối tượng", "Người thực hiện", "Request ID",
    ]);
    for (const r of rows) {
        addSanitizedRow(sheet, [
            formatDateTime(r.createdAt), r.action, r.entityType, r.entityId, r.actorName ?? "Hệ thống", r.requestId ?? "",
        ]);
    }
}

async function buildTermReportSheets(workbook: ExcelJS.Workbook, params: Record<string, unknown>) {
    const fromDate = parseOptionalDate(params.from);
    const toDate = parseOptionalDate(params.to);
    const appDateConds: SQL[] = [];
    if (fromDate) appDateConds.push(gte(schema.applications.appliedAt, fromDate));
    if (toDate) appDateConds.push(lte(schema.applications.appliedAt, toDate));
    const appJoinCond = appDateConds.length ? and(...appDateConds) : undefined;

    const [byFaculty, byMajor, byCompany] = await Promise.all([
        db
            .select({
                facultyName: schema.faculties.name,
                facultyCode: schema.faculties.code,
                students: sql<number>`count(distinct ${schema.studentProfiles.id})::int`,
                verified: sql<number>`count(distinct ${schema.studentProfiles.id}) filter (where ${schema.studentProfiles.verifiedAt} is not null)::int`,
                applications: sql<number>`count(distinct ${schema.applications.id})::int`,
                selected: sql<number>`count(distinct ${schema.applications.id}) filter (where ${schema.applications.status} = 'SELECTED')::int`,
            })
            .from(schema.faculties)
            .leftJoin(schema.studentProfiles, eq(schema.studentProfiles.facultyId, schema.faculties.id))
            .leftJoin(schema.applications, appJoinCond ? and(eq(schema.applications.studentId, schema.studentProfiles.id), appJoinCond) : eq(schema.applications.studentId, schema.studentProfiles.id))
            .groupBy(schema.faculties.id, schema.faculties.name, schema.faculties.code)
            .orderBy(asc(schema.faculties.name)),
        db
            .select({
                majorName: schema.majors.name,
                majorCode: schema.majors.code,
                facultyName: schema.faculties.name,
                students: sql<number>`count(distinct ${schema.studentProfiles.id})::int`,
                applications: sql<number>`count(distinct ${schema.applications.id})::int`,
                selected: sql<number>`count(distinct ${schema.applications.id}) filter (where ${schema.applications.status} = 'SELECTED')::int`,
            })
            .from(schema.majors)
            .innerJoin(schema.faculties, eq(schema.majors.facultyId, schema.faculties.id))
            .leftJoin(schema.studentProfiles, eq(schema.studentProfiles.majorId, schema.majors.id))
            .leftJoin(schema.applications, appJoinCond ? and(eq(schema.applications.studentId, schema.studentProfiles.id), appJoinCond) : eq(schema.applications.studentId, schema.studentProfiles.id))
            .groupBy(schema.majors.id, schema.majors.name, schema.majors.code, schema.faculties.name)
            .orderBy(asc(schema.faculties.name), asc(schema.majors.name)),
        db
            .select({
                companyName: schema.companies.name,
                status: schema.companies.status,
                challenges: sql<number>`count(distinct ${schema.challenges.id})::int`,
                applications: sql<number>`count(distinct ${schema.applications.id})::int`,
                selected: sql<number>`count(distinct ${schema.applications.id}) filter (where ${schema.applications.status} = 'SELECTED')::int`,
            })
            .from(schema.companies)
            .leftJoin(schema.challenges, eq(schema.challenges.companyId, schema.companies.id))
            .leftJoin(schema.applications, appJoinCond ? and(eq(schema.applications.challengeId, schema.challenges.id), appJoinCond) : eq(schema.applications.challengeId, schema.challenges.id))
            .groupBy(schema.companies.id, schema.companies.name, schema.companies.status)
            .orderBy(asc(schema.companies.name)),
    ]);

    const s1 = setupSheet(workbook, "Theo khoa", ["Khoa", "Mã khoa", "Số sinh viên", "Đã xác minh", "Số đơn ứng tuyển", "Được chọn"]);
    for (const r of byFaculty) addSanitizedRow(s1, [r.facultyName, r.facultyCode, r.students, r.verified, r.applications, r.selected]);

    const s2 = setupSheet(workbook, "Theo ngành", ["Ngành", "Mã ngành", "Khoa", "Số sinh viên", "Số đơn ứng tuyển", "Được chọn"]);
    for (const r of byMajor) addSanitizedRow(s2, [r.majorName, r.majorCode, r.facultyName, r.students, r.applications, r.selected]);

    const s3 = setupSheet(workbook, "Theo doanh nghiệp", ["Doanh nghiệp", "Trạng thái", "Số bài toán", "Số đơn ứng tuyển", "Được chọn"]);
    for (const r of byCompany) addSanitizedRow(s3, [r.companyName, COMPANY_STATUS_LABEL[r.status]?.label ?? r.status, r.challenges, r.applications, r.selected]);
}

/** Tạo ExcelJS Workbook theo loại xuất dữ liệu, có kiểm tra quyền và chặn công thức độc hại. */
export async function buildWorkbook(
    kind: ExportKind,
    params: Record<string, unknown>,
    actor: Actor,
): Promise<ExcelJS.Workbook> {
    await assertExportAccess(actor, kind, params);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "JobConnect";
    workbook.created = new Date();

    if (kind === "applicants") await buildApplicantsSheet(workbook, actor, params);
    else if (kind === "ranking") await buildRankingSheet(workbook, actor, params);
    else if (kind === "students") await buildStudentsSheet(workbook, params);
    else if (kind === "companies") await buildCompaniesSheet(workbook, params);
    else if (kind === "audit") await buildAuditSheet(workbook, params);
    else await buildTermReportSheets(workbook, params);

    return workbook;
}
