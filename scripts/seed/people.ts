import type { schema } from "@/lib/db";
import { computeCompleteness } from "@/modules/student/completeness";
import {
    BIOS, CERTIFICATES, COMPANIES, FACULTIES, FEMALE, GOALS, HEADLINES, LOCATIONS, MAJORS, MALE, PROJECTS, REPRESENTATIVES,
    SCHOOL, SKILLS, SKILL_POOLS, SURNAMES, type Archetype,
} from "./data";
import { DAY, Rand, ascii, detId, lerp, pad, slugify } from "./util";

type Ins<T extends { $inferInsert: unknown }> = T["$inferInsert"];

/** Bản ghi tổ chức đã có sẵn trong DB (nếu trường PTIT đã tạo từ trước) để tái sử dụng khóa thay vì chèn trùng. */
export interface ExistingOrg {
    schoolId: string | null;
    faculties: Map<string, string>;
    majors: Map<string, string>;
    skills: Map<string, string>;
}

export interface StudentSeed {
    idx: number;
    userId: string;
    profileId: string;
    name: string;
    email: string;
    archetype: Archetype;
    facultyIdx: number;
    majorIdx: number;
    year: number;
    gpa: string;
    verified: boolean;
    completeness: number;
    shareResults: boolean;
    aiVisible: boolean;
    hours: number;
    location: string;
    openToRemote: boolean;
    github: string | null;
    studentCode: string;
    headline: string;
    bio: string;
    goal: string;
    createdAt: Date;
    verifiedAt: Date | null;
    skills: { skillId: string; name: string; level: number; evidenceUrl: string | null; proven: boolean }[];
    projects: { id: string; kind: "PROJECT" | "CERTIFICATE" | "EXPERIENCE"; title: string; description: string; url: string | null; issuer: string | null; skillIds: string[] }[];
    /** Đã xác minh và hồ sơ >= 80%: đủ điều kiện ứng tuyển. */
    eligible: boolean;
}

export interface CompanySeed {
    idx: number;
    id: string;
    name: string;
    slug: string;
    status: "VERIFIED" | "PENDING" | "REJECTED";
    ownerId: string;
    recruiterId: string | null;
    reviewerId: string | null;
    createdAt: Date;
    verifiedAt: Date | null;
}

export interface People {
    schoolId: string;
    facultyIds: string[];
    majorIds: string[];
    skillIds: Map<string, string>;
    skillNames: Map<string, string>;
    staff: { id: string; name: string }[];
    students: StudentSeed[];
    companies: CompanySeed[];
    userNames: Map<string, string>;
    rows: {
        schools: Ins<typeof schema.schools>[];
        faculties: Ins<typeof schema.faculties>[];
        majors: Ins<typeof schema.majors>[];
        skills: Ins<typeof schema.skills>[];
        users: Ins<typeof schema.users>[];
        companies: Ins<typeof schema.companies>[];
        members: Ins<typeof schema.companyMembers>[];
        verifications: Ins<typeof schema.companyVerifications>[];
        profiles: Ins<typeof schema.studentProfiles>[];
        studentSkills: Ins<typeof schema.studentSkills>[];
        projects: Ins<typeof schema.studentProjects>[];
    };
}

export const DEMO = {
    student: "student.demo@ptit.example",
    company: "company.demo@ptit.example",
    school: "school.demo@ptit.example",
} as const;

const STUDENT_COUNT = 90;
const DEMO_SKILLS = ["React", "TypeScript", "Tailwind CSS", "Node.js", "REST API", "Git", "SQL", "PostgreSQL"];

function personName(rand: Rand, used: Set<string>): { name: string; male: boolean } {
    for (;;) {
        const male = rand.chance(0.55);
        const set = male ? MALE : FEMALE;
        const name = [rand.pick(SURNAMES), rand.pick(set.middle), rand.pick(set.given)].join(" ");
        if (!used.has(name)) {
            used.add(name);
            return { name, male };
        }
    }
}

export function buildPeople(now: Date, existing: ExistingOrg): People {
    const rand = new Rand(20260101);
    const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * DAY);
    const usedNames = new Set<string>(["Trần Minh Khang", "Lê Hoài Nam", "Phạm Thu Hà", "Nguyễn Văn Khoa", "Lê Quang Huy", "Trần Thị Mai", "Đỗ Hữu Phước", "Vũ Ngọc Anh"]);

    // --- Tổ chức ---
    const schoolId = existing.schoolId ?? detId("school:" + SCHOOL.code, at(205));
    const facultyIds = FACULTIES.map((f) => existing.faculties.get(f.code) ?? detId("faculty:" + f.code, at(205)));
    const majorIds = MAJORS.map((m) => existing.majors.get(FACULTIES[m.facultyIdx]!.code + ":" + m.code) ?? detId("major:" + m.code, at(205)));
    const skillIds = new Map<string, string>();
    const skillNames = new Map<string, string>();
    for (const s of SKILLS) {
        const id = existing.skills.get(slugify(s.name)) ?? detId("skill:" + s.name, at(205));
        skillIds.set(s.name, id);
        skillNames.set(id, s.name);
    }

    const rows: People["rows"] = {
        schools: [{ id: schoolId, name: SCHOOL.name, code: SCHOOL.code, createdAt: at(205), updatedAt: at(205) }],
        faculties: FACULTIES.map((f, i) => ({ id: facultyIds[i]!, schoolId, name: f.name, code: f.code, createdAt: at(205), updatedAt: at(205) })),
        majors: MAJORS.map((m, i) => ({ id: majorIds[i]!, facultyId: facultyIds[m.facultyIdx]!, name: m.name, code: m.code, createdAt: at(205), updatedAt: at(205) })),
        skills: SKILLS.map((s) => ({ id: skillIds.get(s.name)!, name: s.name, slug: slugify(s.name), category: s.category, createdAt: at(205), updatedAt: at(205) })),
        users: [], companies: [], members: [], verifications: [], profiles: [], studentSkills: [], projects: [],
    };
    const userNames = new Map<string, string>();
    const addUser = (key: string, name: string, email: string, role: "STUDENT" | "COMPANY" | "SCHOOL", createdAt: Date): string => {
        const id = detId("user:" + key, createdAt);
        rows.users.push({
            id, name, email, emailVerified: true, role, status: "ACTIVE", createdAt, updatedAt: createdAt,
            lastLoginAt: new Date(Math.min(now.getTime() - 60_000, createdAt.getTime() + rand.int(1, 160) * DAY)),
        });
        userNames.set(id, name);
        return id;
    };

    // --- Cán bộ nhà trường ---
    const staff = [
        { id: addUser("school:0", "Phạm Thu Hà", DEMO.school, "SCHOOL", at(204)), name: "Phạm Thu Hà" },
        { id: addUser("school:1", "Nguyễn Văn Khoa", "phong.dtth@ptit.example", "SCHOOL", at(203)), name: "Nguyễn Văn Khoa" },
        { id: addUser("school:2", "Lê Quang Huy", "phong.ctsv@ptit.example", "SCHOOL", at(202)), name: "Lê Quang Huy" },
        { id: addUser("school:3", "Trần Thị Mai", "phong.khcn@ptit.example", "SCHOOL", at(201)), name: "Trần Thị Mai" },
        { id: addUser("school:4", "Đỗ Hữu Phước", "khoa.cntt@ptit.example", "SCHOOL", at(200)), name: "Đỗ Hữu Phước" },
        { id: addUser("school:5", "Vũ Ngọc Anh", "trung-tam.vl@ptit.example", "SCHOOL", at(199)), name: "Vũ Ngọc Anh" },
    ];

    // --- Doanh nghiệp ---
    const companies: CompanySeed[] = COMPANIES.map((c, i) => {
        const createdAt = at(Math.round(lerp(198, 186, i / (COMPANIES.length - 1))));
        const id = detId("company:" + i, createdAt);
        const slug = slugify(c.name.replace(/^Công ty (TNHH|CP) /, ""));
        const verifiedAt = c.status === "VERIFIED" ? new Date(createdAt.getTime() + 2 * DAY) : null;
        const ownerName = i === 0 ? "Lê Hoài Nam" : personName(rand, usedNames).name;
        const ownerEmail = i === 0 ? DEMO.company : "owner@" + c.domain;
        const ownerId = addUser("company:" + i + ":owner", ownerName, ownerEmail, "COMPANY", createdAt);
        let recruiterId: string | null = null;
        let reviewerId: string | null = null;
        if (c.status === "VERIFIED") {
            recruiterId = addUser("company:" + i + ":recruiter", personName(rand, usedNames).name, "tuyendung@" + c.domain, "COMPANY", new Date(createdAt.getTime() + 3 * DAY));
            reviewerId = addUser("company:" + i + ":reviewer", personName(rand, usedNames).name, "ky-thuat@" + c.domain, "COMPANY", new Date(createdAt.getTime() + 3 * DAY));
        }
        rows.companies.push({
            id, name: c.name, slug, taxCode: "0" + String(100000000 + i * 7919).slice(0, 9), description: c.about, industry: c.industry,
            size: c.size, address: "Số " + (10 + i * 3) + " đường mẫu, " + c.city, website: "https://" + c.domain, representative: REPRESENTATIVES[i]!,
            status: c.status, verifiedAt, createdAt, updatedAt: verifiedAt ?? createdAt,
        });
        rows.members.push({ id: detId("member:" + i + ":owner", createdAt), companyId: id, userId: ownerId, role: "OWNER", createdAt, updatedAt: createdAt });
        if (recruiterId) rows.members.push({ id: detId("member:" + i + ":recruiter", createdAt), companyId: id, userId: recruiterId, role: "RECRUITER", createdAt, updatedAt: createdAt });
        if (reviewerId) rows.members.push({ id: detId("member:" + i + ":reviewer", createdAt), companyId: id, userId: reviewerId, role: "REVIEWER", createdAt, updatedAt: createdAt });
        const reviewed = c.status !== "PENDING";
        rows.verifications.push({
            id: detId("verification:" + i, createdAt), companyId: id, status: c.status,
            licenseFileName: "giay-phep-kinh-doanh-mau.pdf",
            note: c.status === "REJECTED" ? "Giấy phép kinh doanh không khớp mã số thuế đã khai." : c.status === "VERIFIED" ? "Hồ sơ hợp lệ." : null,
            reviewedBy: reviewed ? staff[i % 2]!.id : null, reviewedAt: reviewed ? new Date(createdAt.getTime() + 2 * DAY) : null,
            createdAt, updatedAt: createdAt,
        });
        return { idx: i, id, name: c.name, slug, status: c.status, ownerId, recruiterId, reviewerId, createdAt, verifiedAt };
    });

    // --- Sinh viên ---
    const students: StudentSeed[] = [];
    for (let i = 0; i < STUDENT_COUNT; i++) {
        const demo = i === 0;
        const createdAt = at(Math.round(lerp(196, 180, rand.next())));
        const majorIdx = demo ? 0 : rand.int(0, MAJORS.length - 1);
        const major = MAJORS[majorIdx]!;
        const archetype: Archetype = demo ? "web" : rand.pick(major.archetypes);
        const person = demo ? { name: "Trần Minh Khang", male: true } : personName(rand, usedNames);
        const given = person.name.split(" ").slice(-1)[0]!;
        const email = demo ? DEMO.student : "sv" + pad(i) + "." + ascii(given) + "@ptit.example";
        const userId = addUser("student:" + i, person.name, email, "STUDENT", createdAt);
        const profileId = detId("profile:" + i, createdAt);

        const unverified = i >= 55 && i <= 57;
        const sparse = i === 52 || i === 53 || i === 54;
        const year = demo ? 3 : rand.pick([2, 3, 3, 3, 4, 4, 4]);
        const handle = ascii(person.name) + i;
        const github = sparse || (!demo && i % 9 === 4) ? null : "https://github.com/" + handle;

        // Kỹ năng: nhóm chính theo chuyên ngành, thêm vài kỹ năng nhóm phụ.
        const pool = demo ? DEMO_SKILLS : [...rand.sample(SKILL_POOLS[archetype], rand.int(4, 6)), ...rand.sample(SKILL_POOLS[rand.pick(major.archetypes)], 2)];
        const skillNamesPicked = [...new Set(sparse ? pool.slice(0, 2) : pool)];

        const projectDefs: StudentSeed["projects"] = [];
        const templates = rand.sample(PROJECTS[archetype], sparse ? 1 : rand.int(1, 3));
        const pickSkillIds = () => rand.sample(skillNamesPicked, Math.min(skillNamesPicked.length, rand.int(1, 3))).map((n) => skillIds.get(n)!);
        templates.forEach((t, k) => projectDefs.push({
            id: detId("project:" + i + ":" + k, createdAt), kind: "PROJECT", title: t.title, description: t.description,
            url: github ? github + "/" + slugify(t.title).slice(0, 24) : null, issuer: null, skillIds: pickSkillIds(),
        }));
        if (!sparse && rand.chance(0.4)) {
            const cert = rand.pick(CERTIFICATES);
            projectDefs.push({ id: detId("project:" + i + ":cert", createdAt), kind: "CERTIFICATE", title: cert.title, description: "", url: null, issuer: cert.issuer, skillIds: pickSkillIds() });
        }
        if (!sparse && rand.chance(0.3)) {
            projectDefs.push({
                id: detId("project:" + i + ":exp", createdAt), kind: "EXPERIENCE", title: "Thực tập sinh dự án nội bộ khoa", issuer: "Khoa " + FACULTIES[major.facultyIdx]!.name.replace(/^Khoa /, ""),
                description: "Hỗ trợ xây dựng công cụ nội bộ phục vụ quản lý lớp học trong 3 tháng.", url: null, skillIds: pickSkillIds(),
            });
        }
        const provenSet = new Set(projectDefs.flatMap((p) => p.skillIds));
        const skills = skillNamesPicked.map((name) => {
            const skillId = skillIds.get(name)!;
            const evidenceUrl = github && rand.chance(0.3) ? github + "/" + slugify(name) : null;
            const level = demo ? 4 : rand.pick([2, 3, 3, 4, 4, 5]);
            return { skillId, name, level, evidenceUrl, proven: provenSet.has(skillId) || evidenceUrl !== null };
        });

        const goal = sparse ? "" : GOALS[i % GOALS.length]!;
        const studentCode = "B" + (25 - year) + "DC" + major.tag + pad(100 + i, 3);
        const profile = {
            headline: rand.pick(HEADLINES[archetype]), bio: BIOS[i % BIOS.length]!, goal, phone: "0900" + pad(i * 37 + 1000, 6),
        };
        const completeness = computeCompleteness({
            ...profile, studentCode, facultyId: facultyIds[major.facultyIdx]!, majorId: majorIds[majorIdx]!, yearOfStudy: year,
            skillsCount: skills.length, projectsCount: projectDefs.length, cvsCount: 0, githubUrl: github,
        });
        const verifiedAt = unverified ? null : new Date(createdAt.getTime() + rand.int(1, 5) * DAY);
        const hours = rand.int(6, 30);
        const location = rand.pick(LOCATIONS);
        const openToRemote = rand.chance(0.8);
        const shareResults = demo || rand.chance(0.6);
        const aiVisible = demo || !rand.chance(0.12);
        const gpa = (demo ? 3.4 : lerp(2.3, 3.9, rand.next())).toFixed(2);

        rows.profiles.push({
            id: profileId, userId, schoolId, facultyId: facultyIds[major.facultyIdx]!, majorId: majorIds[majorIdx]!, studentCode, yearOfStudy: year, gpa,
            phone: profile.phone, headline: profile.headline, bio: profile.bio, goal, hoursPerWeek: hours, preferredLocation: location, openToRemote,
            githubUrl: github, linkedinUrl: sparse ? null : "https://www.linkedin.com/in/" + handle, verifiedAt, verifiedBy: verifiedAt ? staff[i % 2]!.id : null,
            shareResultsEnabled: shareResults, aiScoreVisible: aiVisible, completeness, createdAt, updatedAt: verifiedAt ?? createdAt,
        });
        for (const s of skills) {
            rows.studentSkills.push({ id: detId("sskill:" + i + ":" + s.name, createdAt), studentId: profileId, skillId: s.skillId, level: s.level, evidenceUrl: s.evidenceUrl, createdAt, updatedAt: createdAt });
        }
        for (const p of projectDefs) {
            rows.projects.push({
                id: p.id, studentId: profileId, kind: p.kind, title: p.title, description: p.description, url: p.url, issuer: p.issuer, skillIds: p.skillIds,
                startedAt: new Date(createdAt.getTime() - 120 * DAY).toISOString().slice(0, 10), endedAt: new Date(createdAt.getTime() - 40 * DAY).toISOString().slice(0, 10),
                createdAt, updatedAt: createdAt,
            });
        }
        students.push({
            idx: i, userId, profileId, name: person.name, email, archetype, facultyIdx: major.facultyIdx, majorIdx, year, gpa, verified: !unverified, completeness,
            shareResults, aiVisible, hours, location, openToRemote, github, studentCode, headline: profile.headline, bio: profile.bio, goal, createdAt, verifiedAt,
            skills, projects: projectDefs, eligible: !unverified && completeness >= 80,
        });
    }

    return { schoolId, facultyIds, majorIds, skillIds, skillNames, staff, students, companies, userNames, rows };
}
