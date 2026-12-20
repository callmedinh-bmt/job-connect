import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { inArray } from "drizzle-orm";
import ExcelJS from "exceljs";
import { z } from "zod";
import { addDays } from "@/lib/datetime";
import { db, schema, type Tx } from "@/lib/db";
import { newId } from "@/lib/ids";
import { moduleLogger } from "@/lib/logger";
import { renderMail } from "@/lib/mailer";
import { enqueue } from "@/lib/queue";
import type { Actor } from "@/lib/session";
import { AppError } from "@/modules/common/errors";
import { audit, notify, withTx, type AfterCommit } from "@/modules/common/tx";
import { computeCompleteness } from "@/modules/student/completeness";
import { assertSchoolActor } from "./policy";

const log = moduleLogger("school:import");
const emailSchema = z.string().email();

export interface StudentImportRowResult {
    rowNumber: number;
    studentCode: string;
    name: string;
    email: string;
    faculty: string;
    major: string;
    yearOfStudy: number | null;
    valid: boolean;
    errors: string[];
}

export interface StudentImportPreviewResult {
    mode: "preview";
    totalRows: number;
    validCount: number;
    invalidCount: number;
    rows: StudentImportRowResult[];
}

export interface StudentImportCommitResult {
    mode: "commit";
    totalRows: number;
    importedCount: number;
    skippedCount: number;
    importedStudentIds: string[];
    rows: StudentImportRowResult[];
}

type ColumnKey = "studentCode" | "name" | "email" | "faculty" | "major" | "yearOfStudy" | "phone";

interface ParsedExcelRow {
    rowNumber: number;
    studentCode: string;
    name: string;
    email: string;
    faculty: string;
    major: string;
    yearRaw: string;
    phone: string | null;
}

interface ValidatedImportRow {
    row: StudentImportRowResult;
    schoolId: string;
    facultyId: string;
    majorId: string;
    phone: string | null;
}

interface PreparedStudentInsert {
    userId: string;
    studentId: string;
    resetToken: string;
    passwordHash: string;
    email: string;
    name: string;
    studentCode: string;
    schoolId: string;
    facultyId: string;
    majorId: string;
    yearOfStudy: number | null;
    phone: string | null;
    completeness: number;
}

function normalizeHeader(raw: string): string {
    return raw
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "d")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
}

const HEADER_ALIASES: Record<string, ColumnKey> = {
    mssv: "studentCode",
    masv: "studentCode",
    masinhvien: "studentCode",
    studentcode: "studentCode",
    hoten: "name",
    hovaten: "name",
    ten: "name",
    name: "name",
    fullname: "name",
    email: "email",
    khoa: "faculty",
    makhoa: "faculty",
    faculty: "faculty",
    facultycode: "faculty",
    nganh: "major",
    manganh: "major",
    major: "major",
    majorcode: "major",
    namhoc: "yearOfStudy",
    year: "yearOfStudy",
    yearofstudy: "yearOfStudy",
    sdt: "phone",
    sodienthoai: "phone",
    phone: "phone",
};

function cellToText(value: ExcelJS.CellValue): string {
    if (value === null || value === undefined) return "";
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
        return String(value).trim();
    }
    if (value instanceof Date) return value.toISOString();
    if (typeof value === "object") {
        if ("text" in value && typeof value.text === "string") return value.text.trim();
        if ("richText" in value && Array.isArray(value.richText)) {
            return value.richText.map((r) => r.text).join("").trim();
        }
        if ("result" in value && value.result !== undefined) return String(value.result).trim();
    }
    return "";
}

async function parseExcelBuffer(buffer: Buffer | Uint8Array | ArrayBuffer): Promise<ParsedExcelRow[]> {
    const workbook = new ExcelJS.Workbook();
    const rawBuf = Buffer.isBuffer(buffer)
        ? buffer
        : buffer instanceof ArrayBuffer
          ? Buffer.from(new Uint8Array(buffer))
          : Buffer.from(buffer);

    try {
        await workbook.xlsx.load(rawBuf as never);
    } catch {
        throw new AppError("VALIDATION", "Không thể đọc tệp Excel (.xlsx)");
    }

    const sheet = workbook.worksheets[0];
    if (!sheet || sheet.rowCount < 1) {
        throw new AppError("VALIDATION", "Tệp Excel trống hoặc không có trang tính hợp lệ");
    }

    const colMap = new Map<number, ColumnKey>();
    sheet.getRow(1).eachCell((cell, colNumber) => {
        const key = HEADER_ALIASES[normalizeHeader(cellToText(cell.value))];
        if (key && !Array.from(colMap.values()).includes(key)) {
            colMap.set(colNumber, key);
        }
    });

    const requiredCols: ColumnKey[] = ["studentCode", "name", "email", "faculty", "major"];
    const present = new Set(colMap.values());
    if (requiredCols.some((c) => !present.has(c))) {
        throw new AppError("VALIDATION", "Thiếu cột bắt buộc trong tệp Excel (MSSV, Họ tên, Email, Khoa, Ngành)");
    }

    const rows: ParsedExcelRow[] = [];
    for (let r = 2; r <= sheet.rowCount; r += 1) {
        const row = sheet.getRow(r);
        const rec: Record<ColumnKey, string> = {
            studentCode: "",
            name: "",
            email: "",
            faculty: "",
            major: "",
            yearOfStudy: "",
            phone: "",
        };
        for (const [colIdx, key] of colMap.entries()) {
            rec[key] = cellToText(row.getCell(colIdx).value);
        }
        const isEmpty = !rec.studentCode && !rec.name && !rec.email && !rec.faculty && !rec.major;
        if (isEmpty) continue;
        rows.push({
            rowNumber: r,
            studentCode: rec.studentCode,
            name: rec.name,
            email: rec.email.toLowerCase(),
            faculty: rec.faculty,
            major: rec.major,
            yearRaw: rec.yearOfStudy,
            phone: rec.phone || null,
        });
    }
    return rows;
}

async function loadCatalogAndExisting(parsedRows: ParsedExcelRow[]) {
    const candidateEmails = [...new Set(parsedRows.map((r) => r.email).filter(Boolean))];
    const candidateCodes = [...new Set(parsedRows.map((r) => r.studentCode).filter(Boolean))];

    const [facultyRows, majorRows, existingUsers, existingProfiles] = await Promise.all([
        db.select({ id: schema.faculties.id, schoolId: schema.faculties.schoolId, code: schema.faculties.code, name: schema.faculties.name }).from(schema.faculties),
        db.select({ id: schema.majors.id, facultyId: schema.majors.facultyId, code: schema.majors.code, name: schema.majors.name }).from(schema.majors),
        candidateEmails.length
            ? db.select({ email: schema.users.email }).from(schema.users).where(inArray(schema.users.email, candidateEmails))
            : Promise.resolve([]),
        candidateCodes.length
            ? db.select({ studentCode: schema.studentProfiles.studentCode }).from(schema.studentProfiles).where(inArray(schema.studentProfiles.studentCode, candidateCodes))
            : Promise.resolve([]),
    ]);

    const facultyByKey = new Map<string, (typeof facultyRows)[number]>();
    for (const f of facultyRows) {
        facultyByKey.set(f.code.toLowerCase(), f);
        facultyByKey.set(normalizeHeader(f.name), f);
    }

    const majorByKey = new Map<string, (typeof majorRows)[number][]>();
    for (const m of majorRows) {
        for (const k of [m.code.toLowerCase(), normalizeHeader(m.name)]) {
            const list = majorByKey.get(k);
            if (list) list.push(m);
            else majorByKey.set(k, [m]);
        }
    }

    return {
        facultyByKey,
        majorByKey,
        existingEmails: new Set(existingUsers.map((u) => u.email.toLowerCase())),
        existingCodes: new Set(existingProfiles.map((p) => p.studentCode?.toLowerCase()).filter((v): v is string => Boolean(v))),
    };
}

function validateSingleRow(
    raw: ParsedExcelRow,
    refs: Awaited<ReturnType<typeof loadCatalogAndExisting>>,
    seenCodes: Set<string>,
    seenEmails: Set<string>,
): { rowResult: StudentImportRowResult; validEntry: ValidatedImportRow | null } {
    const errors: string[] = [];
    const codeKey = raw.studentCode.toLowerCase();

    if (!raw.studentCode) errors.push("Thiếu MSSV");
    else if (seenCodes.has(codeKey)) errors.push("Trùng MSSV trong tệp");
    else if (refs.existingCodes.has(codeKey)) errors.push("Trùng MSSV đã tồn tại trên hệ thống");

    if (!raw.name) errors.push("Thiếu họ tên");
    if (!raw.email || !emailSchema.safeParse(raw.email).success) errors.push("Email không hợp lệ");
    else if (seenEmails.has(raw.email)) errors.push("Trùng email trong tệp");
    else if (refs.existingEmails.has(raw.email)) errors.push("Trùng email đã tồn tại trên hệ thống");

    const faculty = raw.faculty
        ? refs.facultyByKey.get(raw.faculty.toLowerCase()) ?? refs.facultyByKey.get(normalizeHeader(raw.faculty))
        : undefined;
    if (!faculty) errors.push("Khoa không tồn tại");

    const majorCandidates = raw.major
        ? refs.majorByKey.get(raw.major.toLowerCase()) ?? refs.majorByKey.get(normalizeHeader(raw.major)) ?? []
        : [];
    const major = faculty ? majorCandidates.find((m) => m.facultyId === faculty.id) : majorCandidates[0];
    if (majorCandidates.length === 0) errors.push("Ngành không tồn tại");
    else if (faculty && !major) errors.push("Ngành không thuộc khoa đã chọn");

    let yearOfStudy: number | null = null;
    if (raw.yearRaw) {
        const parsedYear = Number(raw.yearRaw);
        if (!Number.isInteger(parsedYear) || parsedYear < 1 || parsedYear > 8) errors.push("Năm học phải là số nguyên từ 1 đến 8");
        else yearOfStudy = parsedYear;
    }

    if (raw.studentCode) seenCodes.add(codeKey);
    if (raw.email) seenEmails.add(raw.email);

    const rowResult: StudentImportRowResult = {
        rowNumber: raw.rowNumber,
        studentCode: raw.studentCode,
        name: raw.name,
        email: raw.email,
        faculty: raw.faculty,
        major: raw.major,
        yearOfStudy,
        valid: errors.length === 0,
        errors,
    };
    const validEntry =
        errors.length === 0 && faculty && major
            ? { row: rowResult, schoolId: faculty.schoolId, facultyId: faculty.id, majorId: major.id, phone: raw.phone }
            : null;
    return { rowResult, validEntry };
}

function validateParsedRows(
    parsedRows: ParsedExcelRow[],
    refs: Awaited<ReturnType<typeof loadCatalogAndExisting>>,
): { allRows: StudentImportRowResult[]; validRows: ValidatedImportRow[] } {
    const seenCodes = new Set<string>();
    const seenEmails = new Set<string>();
    const allRows: StudentImportRowResult[] = [];
    const validRows: ValidatedImportRow[] = [];

    for (const raw of parsedRows) {
        const { rowResult, validEntry } = validateSingleRow(raw, refs, seenCodes, seenEmails);
        allRows.push(rowResult);
        if (validEntry) validRows.push(validEntry);
    }
    return { allRows, validRows };
}

async function prepareStudentInserts(validRows: ValidatedImportRow[]): Promise<PreparedStudentInsert[]> {
    return Promise.all(
        validRows.map(async ({ row, schoolId, facultyId, majorId, phone }) => {
            const randomPass = randomBytes(18).toString("base64url");
            const passwordHash = await hashPassword(randomPass);
            const completeness = computeCompleteness({
                phone,
                studentCode: row.studentCode,
                facultyId,
                majorId,
                yearOfStudy: row.yearOfStudy,
                skillsCount: 0,
                projectsCount: 0,
                cvsCount: 0,
            });
            return {
                userId: newId(),
                studentId: newId(),
                resetToken: randomBytes(24).toString("hex"),
                passwordHash,
                email: row.email,
                name: row.name,
                studentCode: row.studentCode,
                schoolId,
                facultyId,
                majorId,
                yearOfStudy: row.yearOfStudy,
                phone,
                completeness,
            };
        }),
    );
}

async function commitStudentsInTx(
    tx: Tx,
    after: AfterCommit,
    actor: Actor,
    prepared: PreparedStudentInsert[],
    totalRows: number,
    skippedCount: number,
): Promise<void> {
    const now = new Date();
    const expiresAt = addDays(now, 7);
    const appUrl = process.env.APP_URL ?? "";

    await tx.insert(schema.users).values(
        prepared.map((p) => ({
            id: p.userId,
            name: p.name,
            email: p.email,
            emailVerified: true,
            role: "STUDENT" as const,
            status: "ACTIVE" as const,
        })),
    );

    await tx.insert(schema.accounts).values(
        prepared.map((p) => ({
            id: newId(),
            accountId: p.userId,
            providerId: "credential",
            userId: p.userId,
            password: p.passwordHash,
        })),
    );

    await tx.insert(schema.studentProfiles).values(
        prepared.map((p) => ({
            id: p.studentId,
            userId: p.userId,
            schoolId: p.schoolId,
            facultyId: p.facultyId,
            majorId: p.majorId,
            studentCode: p.studentCode,
            yearOfStudy: p.yearOfStudy,
            phone: p.phone,
            verifiedAt: now,
            verifiedBy: actor.id,
            completeness: p.completeness,
        })),
    );

    await tx.insert(schema.verifications).values(
        prepared.map((p) => ({
            id: newId(),
            identifier: `reset-password:${p.resetToken}`,
            value: p.userId,
            expiresAt,
        })),
    );

    for (const p of prepared) {
        await notify(tx, after, {
            userId: p.userId,
            type: "STUDENT_VERIFICATION",
            title: "Tài khoản sinh viên đã được khởi tạo và xác minh",
            body: "Nhà trường đã tạo và xác minh hồ sơ sinh viên của bạn. Hãy cập nhật mật khẩu và hoàn thiện hồ sơ để ứng tuyển.",
            link: "/student/profile",
            dedupeKey: `student_import:${p.studentId}`,
            email: false,
        });

        const resetUrl = `${appUrl}/reset-password?token=${p.resetToken}`;
        const mail = renderMail({
            title: "Kích hoạt tài khoản sinh viên JobConnect",
            body: `Xin chào ${p.name},\nNhà trường đã khởi tạo và xác minh tài khoản sinh viên (${p.studentCode}) cho bạn. Vui lòng đặt mật khẩu mới để đăng nhập.`,
            actionUrl: resetUrl,
            actionLabel: "Đặt mật khẩu",
        });
        after.push(() =>
            enqueue("mail.send", {
                to: p.email,
                subject: "Kích hoạt tài khoản sinh viên JobConnect",
                html: mail.html,
                text: mail.text,
            }),
        );
    }

    await audit(tx, {
        actorId: actor.id,
        action: "student.import",
        entityType: "student_profile",
        entityId: actor.id,
        after: { totalRows, importedCount: prepared.length, skippedCount },
        requestId: actor.requestId,
    });
}

export async function importStudentsFromExcel(
    actor: Actor,
    buffer: Buffer | Uint8Array | ArrayBuffer,
    mode: "preview",
): Promise<StudentImportPreviewResult>;
export async function importStudentsFromExcel(
    actor: Actor,
    buffer: Buffer | Uint8Array | ArrayBuffer,
    mode: "commit",
): Promise<StudentImportCommitResult>;
export async function importStudentsFromExcel(
    actor: Actor,
    buffer: Buffer | Uint8Array | ArrayBuffer,
    mode?: "preview" | "commit",
): Promise<StudentImportPreviewResult | StudentImportCommitResult>;
export async function importStudentsFromExcel(
    actor: Actor,
    buffer: Buffer | Uint8Array | ArrayBuffer,
    mode: "preview" | "commit" = "preview",
): Promise<StudentImportPreviewResult | StudentImportCommitResult> {
    assertSchoolActor(actor);

    const parsedRows = await parseExcelBuffer(buffer);
    const refs = await loadCatalogAndExisting(parsedRows);
    const { allRows, validRows } = validateParsedRows(parsedRows, refs);

    if (mode === "preview") {
        return {
            mode: "preview",
            totalRows: allRows.length,
            validCount: validRows.length,
            invalidCount: allRows.length - validRows.length,
            rows: allRows,
        };
    }

    log.info({ actorId: actor.id, totalRows: allRows.length, validCount: validRows.length, requestId: actor.requestId }, "importStudents commit started");
    if (validRows.length === 0) {
        return {
            mode: "commit",
            totalRows: allRows.length,
            importedCount: 0,
            skippedCount: allRows.length,
            importedStudentIds: [],
            rows: allRows,
        };
    }

    const prepared = await prepareStudentInserts(validRows);
    const skippedCount = allRows.length - validRows.length;
    await withTx((tx, after) => commitStudentsInTx(tx, after, actor, prepared, allRows.length, skippedCount));
    log.info({ actorId: actor.id, importedCount: prepared.length, requestId: actor.requestId }, "importStudents commit completed");

    return {
        mode: "commit",
        totalRows: allRows.length,
        importedCount: prepared.length,
        skippedCount,
        importedStudentIds: prepared.map((p) => p.studentId),
        rows: allRows,
    };
}

const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

export async function readExcelUploadBuffer(req: Request): Promise<Buffer> {
    const form = await req.formData().catch(() => {
        throw new AppError("VALIDATION", "Yêu cầu phải gửi dạng multipart/form-data");
    });
    const file = form.get("file");
    if (!(file instanceof File)) {
        throw new AppError("VALIDATION", "Thiếu tệp Excel tải lên (trường 'file')");
    }
    if (file.size === 0 || file.size > MAX_IMPORT_BYTES) {
        throw new AppError("VALIDATION", "Kích thước tệp Excel phải từ 1 byte đến 10 MB");
    }
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
        throw new AppError("VALIDATION", "Chỉ hỗ trợ định dạng tệp .xlsx");
    }
    return Buffer.from(await file.arrayBuffer());
}

export async function previewStudentsImport(
    actor: Actor,
    buffer: Buffer | Uint8Array | ArrayBuffer,
): Promise<StudentImportPreviewResult> {
    return importStudentsFromExcel(actor, buffer, "preview");
}

export async function commitStudentsImport(
    actor: Actor,
    buffer: Buffer | Uint8Array | ArrayBuffer,
): Promise<StudentImportCommitResult> {
    return importStudentsFromExcel(actor, buffer, "commit");
}
