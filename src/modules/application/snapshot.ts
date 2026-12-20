import { eq } from "drizzle-orm";
import { schema, type DbOrTx } from "@/lib/db";
import { AppError } from "../common/errors";

async function loadProfileHeader(dbOrTx: DbOrTx, studentId: string) {
    const rows = await dbOrTx
        .select({
            studentId: schema.studentProfiles.id,
            fullName: schema.users.name,
            studentCode: schema.studentProfiles.studentCode,
            schoolId: schema.studentProfiles.schoolId,
            schoolName: schema.schools.name,
            facultyId: schema.studentProfiles.facultyId,
            facultyName: schema.faculties.name,
            majorId: schema.studentProfiles.majorId,
            majorName: schema.majors.name,
            yearOfStudy: schema.studentProfiles.yearOfStudy,
            gpa: schema.studentProfiles.gpa,
            headline: schema.studentProfiles.headline,
            bio: schema.studentProfiles.bio,
            goal: schema.studentProfiles.goal,
            hoursPerWeek: schema.studentProfiles.hoursPerWeek,
            preferredLocation: schema.studentProfiles.preferredLocation,
            openToRemote: schema.studentProfiles.openToRemote,
            githubUrl: schema.studentProfiles.githubUrl,
            linkedinUrl: schema.studentProfiles.linkedinUrl,
            completeness: schema.studentProfiles.completeness,
            verifiedAt: schema.studentProfiles.verifiedAt,
        })
        .from(schema.studentProfiles)
        .innerJoin(schema.users, eq(schema.studentProfiles.userId, schema.users.id))
        .leftJoin(schema.schools, eq(schema.studentProfiles.schoolId, schema.schools.id))
        .leftJoin(schema.faculties, eq(schema.studentProfiles.facultyId, schema.faculties.id))
        .leftJoin(schema.majors, eq(schema.studentProfiles.majorId, schema.majors.id))
        .where(eq(schema.studentProfiles.id, studentId))
        .limit(1);
    return rows[0];
}

async function loadProfileSkills(dbOrTx: DbOrTx, studentId: string) {
    return dbOrTx
        .select({
            skillId: schema.studentSkills.skillId,
            name: schema.skills.name,
            slug: schema.skills.slug,
            category: schema.skills.category,
            level: schema.studentSkills.level,
            evidenceUrl: schema.studentSkills.evidenceUrl,
        })
        .from(schema.studentSkills)
        .innerJoin(schema.skills, eq(schema.studentSkills.skillId, schema.skills.id))
        .where(eq(schema.studentSkills.studentId, studentId));
}

async function loadProfileProjects(dbOrTx: DbOrTx, studentId: string) {
    return dbOrTx
        .select({
            id: schema.studentProjects.id,
            kind: schema.studentProjects.kind,
            title: schema.studentProjects.title,
            description: schema.studentProjects.description,
            url: schema.studentProjects.url,
            issuer: schema.studentProjects.issuer,
            skillIds: schema.studentProjects.skillIds,
            startedAt: schema.studentProjects.startedAt,
            endedAt: schema.studentProjects.endedAt,
        })
        .from(schema.studentProjects)
        .where(eq(schema.studentProjects.studentId, studentId));
}

/**
 * Dựng profileSnapshot chỉ từ dữ liệu hồ sơ của chính sinh viên (student_profiles + skills + projects).
 * Tuyệt đối không chứa email hay số điện thoại.
 */
export async function buildProfileSnapshot(dbOrTx: DbOrTx, studentId: string): Promise<Record<string, unknown>> {
    const [profile, skills, projects] = await Promise.all([
        loadProfileHeader(dbOrTx, studentId),
        loadProfileSkills(dbOrTx, studentId),
        loadProfileProjects(dbOrTx, studentId),
    ]);
    if (!profile) {
        throw new AppError("NOT_FOUND", "Không tìm thấy hồ sơ sinh viên");
    }
    return {
        ...profile,
        verifiedAt: profile.verifiedAt ? profile.verifiedAt.toISOString() : null,
        skills,
        projects,
    };
}
