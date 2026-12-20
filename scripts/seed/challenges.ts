import type { schema } from "@/lib/db";
import type { ApplicationStatus, ChallengeStatus, NotificationType } from "@/modules/common/enums";
import { APPLICATION_STATUS_LABEL } from "@/modules/common/labels";
import { aggregateScores, rankSubmissions } from "@/modules/grading/scoring";
import { buildChallengeText, hashContent } from "@/modules/matching/text";
import {
    CHALLENGES, COMMENTS_HIGH, COMMENTS_LOW, COMMENTS_MID, CRITERIA, MOTIVATIONS, QUESTIONS, REJECT_REASONS,
    type ChallengeDef,
} from "./data";
import type { CompanySeed, People, StudentSeed } from "./people";
import { DAY, HOUR, Rand, detId, lerp, slugify } from "./util";

type Ins<T extends { $inferInsert: unknown }> = T["$inferInsert"];

export const TERMS_VERSION = "2026-01";
export const IP_TERMS_VERSION = "ip-terms-v1";

export interface AuditEvt {
    actor: string | null;
    action: string;
    entityType: string;
    entityId: string;
    at: Date;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
}
export interface NoteEvt { userId: string; type: NotificationType; title: string; body: string; link: string; at: Date; key: string }

export interface ChallengeSeed {
    idx: number;
    id: string;
    def: ChallengeDef;
    company: CompanySeed;
    status: ChallengeStatus;
    createdAt: Date;
    opensAt: Date | null;
    applyDeadline: Date | null;
    workStartsAt: Date | null;
    submitDeadline: Date | null;
    resultsDueAt: Date | null;
    publishedAt: Date | null;
    workMode: "ONSITE" | "REMOTE" | "HYBRID";
    location: string;
    targetMajorIds: string[];
    targetYears: number[];
    hoursPerWeek: number | null;
    reqSkills: { skillId: string; name: string; level: number }[];
    prefSkills: { skillId: string; name: string; level: number }[];
    criteria: { id: string; position: number; name: string; weight: number; category: string }[];
    graders: string[];
    title: string;
}

export interface AppSeed {
    id: string;
    ch: ChallengeSeed;
    student: StudentSeed;
    status: ApplicationStatus;
    appliedAt: Date;
    purgedAt: Date | null;
    hadInterview: boolean;
}
export interface PublishedResult { studentIdx: number; total: number; publishedAt: Date; challengeIdx: number }

type Rows = {
    challenges: Ins<typeof schema.challenges>[];
    challengeSkills: Ins<typeof schema.challengeSkills>[];
    criteria: Ins<typeof schema.challengeCriteria>[];
    reviews: Ins<typeof schema.challengeReviews>[];
    snapshots: Ins<typeof schema.challengeSnapshots>[];
    questions: Ins<typeof schema.challengeQuestions>[];
    applications: Ins<typeof schema.applications>[];
    history: Ins<typeof schema.applicationStatusHistory>[];
    consents: Ins<typeof schema.consents>[];
    submissions: Ins<typeof schema.submissions>[];
    assignments: Ins<typeof schema.gradingAssignments>[];
    scores: Ins<typeof schema.scores>[];
    results: Ins<typeof schema.results>[];
    appeals: Ins<typeof schema.appeals>[];
    interviews: Ins<typeof schema.interviews>[];
};

export interface World {
    challenges: ChallengeSeed[];
    apps: AppSeed[];
    published: PublishedResult[];
    rows: Rows;
    audits: AuditEvt[];
    notes: NoteEvt[];
}

/** Ngày công bố kết quả của các bài CLOSED (tính ngược từ hôm nay). Bài 11 mới công bố để còn trong thời hạn phúc tra. */
const CLOSED_PUB_DAYS: Record<number, number> = { 0: 20, 11: 3, 12: 50, 13: 80, 22: 105, 28: 125 };
/** Số bài nộp đã chấm của mỗi bài CLOSED. */
const CLOSED_GRADED: Record<number, number> = { 0: 16, 11: 16, 12: 15, 13: 14, 22: 14, 28: 13 };
const GRADING_SPLIT: Record<number, { graded: number; pending: number }> = { 1: { graded: 4, pending: 6 }, 14: { graded: 5, pending: 4 }, 25: { graded: 3, pending: 5 } };
const OPEN_COMPOSITION: Record<number, ApplicationStatus[]> = {
    2: ["APPLIED", "APPLIED", "APPLIED", "APPLIED", "APPLIED", "APPLIED", "APPLIED", "WITHDRAWN"],
    3: ["APPLIED", "APPLIED", "APPLIED", "APPLIED", "APPLIED", "APPLIED", "REJECTED", "WITHDRAWN"],
    15: ["APPLIED", "APPLIED", "APPLIED", "APPLIED", "APPLIED", "REJECTED", "WITHDRAWN"],
    16: ["APPLIED", "APPLIED", "APPLIED", "APPLIED", "APPLIED", "APPLIED", "WITHDRAWN"],
    21: ["APPLIED", "APPLIED", "APPLIED", "APPLIED", "APPLIED", "REJECTED"],
    23: ["APPLIED", "APPLIED", "APPLIED", "APPLIED", "APPLIED", "WITHDRAWN"],
    27: ["APPLIED", "APPLIED", "APPLIED", "APPLIED", "APPLIED"],
};
/** Trạng thái đơn của sinh viên demo theo từng bài toán. */
const DEMO_PINS: Record<number, ApplicationStatus> = {
    0: "INTERVIEW", 1: "SUBMITTED", 2: "APPLIED", 3: "REJECTED", 4: "SHORTLISTED", 5: "APPLIED", 11: "NOT_SELECTED", 12: "FORFEITED", 15: "WITHDRAWN", 17: "SUBMITTED",
};
/** Bài toán bổ sung (không có trong bảng cố định ở trên) dùng giá trị suy ra từ chỉ số để dữ liệu vẫn ổn định giữa các lần chạy. */
const closedPubDays = (idx: number) => CLOSED_PUB_DAYS[idx] ?? 5 + ((idx * 9) % 150);
const closedGraded = (idx: number) => CLOSED_GRADED[idx] ?? 12 + (idx % 5);
const gradingSplit = (idx: number) => GRADING_SPLIT[idx] ?? { graded: 4, pending: 5 };
const openComposition = (idx: number): ApplicationStatus[] =>
    OPEN_COMPOSITION[idx] ?? [...Array.from({ length: 5 + (idx % 3) }, () => "APPLIED" as const), ...(idx % 2 ? (["REJECTED"] as const) : []), "WITHDRAWN"];
const APPEAL_CYCLE = ["OPEN", "COMPANY_REPLIED", "RESOLVED_UPHELD", "RESOLVED_ADJUSTED"] as const;
const INTERVIEW_CYCLE = ["CONFIRMED", "PROPOSED", "RESCHEDULE_REQUESTED", "CONFIRMED", "PROPOSED", "RESCHEDULE_REQUESTED"] as const;
const APPEAL_STATUS_BY_CHALLENGE: Record<number, "OPEN" | "COMPANY_REPLIED" | "RESOLVED_UPHELD" | "RESOLVED_ADJUSTED"> = {
    0: "RESOLVED_UPHELD", 11: "OPEN", 12: "COMPANY_REPLIED", 13: "RESOLVED_ADJUSTED", 22: "RESOLVED_UPHELD", 28: "OPEN",
};

function composition(idx: number, def: ChallengeDef): ApplicationStatus[] {
    const rep = (s: ApplicationStatus, n: number) => Array.from({ length: n }, () => s);
    switch (def.status) {
        case "CLOSED": {
            const g = closedGraded(idx);
            const pos = (idx % 3) + 1;
            return [...rep("SELECTED", pos), "INTERVIEW", "GRADED", ...rep("NOT_SELECTED", g - pos - 2), "FORFEITED", "REJECTED", "REJECTED", "WITHDRAWN"];
        }
        case "GRADING": {
            const s = gradingSplit(idx);
            return [...rep("GRADED", s.graded), ...rep("SUBMITTED", s.pending), "FORFEITED", "REJECTED"];
        }
        case "IN_PROGRESS": return [...rep("SHORTLISTED", 5), ...rep("SUBMITTED", 3), ...rep("REJECTED", 3), "WITHDRAWN"];
        case "SCREENING": return [...rep("SHORTLISTED", 3), ...rep("APPLIED", 5), ...rep("REJECTED", 2), "WITHDRAWN"];
        case "OPEN": return openComposition(idx);
        default: return [];
    }
}

const SUBMITTED_SET = new Set<ApplicationStatus>(["SUBMITTED", "GRADED", "INTERVIEW", "SELECTED", "NOT_SELECTED"]);
const GRADED_SET = new Set<ApplicationStatus>(["GRADED", "INTERVIEW", "SELECTED", "NOT_SELECTED"]);

export function buildWorld(now: Date, people: People, retentionDays: number): World {
    const rand = new Rand(7770001);
    const nowMs = now.getTime();
    const add = (d: Date, days: number) => new Date(d.getTime() + days * DAY);
    const before = (d: Date) => new Date(Math.min(d.getTime(), nowMs - HOUR));
    const rows: Rows = {
        challenges: [], challengeSkills: [], criteria: [], reviews: [], snapshots: [], questions: [], applications: [], history: [], consents: [],
        submissions: [], assignments: [], scores: [], results: [], appeals: [], interviews: [],
    };
    const world: World = { challenges: [], apps: [], published: [], rows, audits: [], notes: [] };
    const audit = (e: AuditEvt) => world.audits.push(e);
    const notify = (userId: string, type: NotificationType, title: string, body: string, link: string, at: Date, key: string) =>
        world.notes.push({ userId, type, title, body, link, at, key });

    const demoStudent = people.students[0]!;
    const eligible = people.students.filter((s) => s.eligible && s.idx !== 0);
    const staffIds = people.staff.map((s) => s.id);
    let closedOrder = 0;
    let appealSeq = 0;
    const appealCandidates: AppSeed[] = [];

    for (const [idx, def] of CHALLENGES.entries()) {
        const company = people.companies[def.company]!;
        const status = def.status as ChallengeStatus;
        const creator = idx % 2 === 0 ? company.ownerId : (company.recruiterId ?? company.ownerId);
        const recruiter = company.recruiterId ?? company.ownerId;

        // ---- Mốc thời gian (chuỗi cố định: nhận đơn +14 ngày, bắt đầu +17, hạn nộp +31, hạn công bố +45 ngày kể từ lúc mở) ----
        let O: Date | null = null;
        let P: Date | null = null;
        switch (status) {
            case "CLOSED": { P = add(now, -closedPubDays(idx)); O = add(P, -rand.int(6, 12) - 31); break; }
            case "GRADING": O = add(now, idx === 25 ? -51 : -rand.int(2, 6) - 31); break;
            case "IN_PROGRESS": O = add(now, -rand.int(2, 5) - 17); break;
            case "SCREENING": O = new Date(nowMs - 36 * HOUR - 14 * DAY); break;
            case "OPEN": O = add(now, -rand.int(4, 9)); break;
            case "APPROVED": O = add(now, rand.int(2, 5)); break;
            case "PENDING_REVIEW": case "CHANGES_REQUESTED": case "REJECTED": O = add(now, rand.int(10, 14)); break;
            case "CANCELLED": O = add(now, -12); break;
            default: O = null;
        }
        const A = O ? add(O, 14) : idx === 20 ? add(now, 20) : null;
        const W = O ? add(O, 17) : null;
        const S = O ? add(O, 31) : null;
        const due = O && ["IN_PROGRESS", "GRADING", "CLOSED"].includes(status) ? add(O, 45) : null;

        // ---- Vòng đời duyệt ----
        const opened = O !== null && O.getTime() <= nowMs;
        const approvedAt = ["APPROVED", "OPEN", "SCREENING", "IN_PROGRESS", "GRADING", "CLOSED", "CANCELLED"].includes(status) ? (opened ? add(O!, -3) : add(now, -3)) : null;
        let submittedAt: Date | null = null;
        let reviewedAt: Date | null = approvedAt;
        let createdAt: Date;
        if (approvedAt) { submittedAt = add(approvedAt, -3); createdAt = add(submittedAt, -3); }
        else if (status === "PENDING_REVIEW") { createdAt = add(now, -8); submittedAt = add(now, -2); }
        else if (status === "CHANGES_REQUESTED") { createdAt = add(now, -14); submittedAt = add(now, -9); reviewedAt = add(now, -6); }
        else if (status === "REJECTED") { createdAt = add(now, -30); submittedAt = add(now, -25); reviewedAt = add(now, -20); }
        else createdAt = add(now, idx === 6 ? -5 : -11);
        const cancelledAt = status === "CANCELLED" ? add(now, -3) : null;

        const id = detId("challenge:" + idx, createdAt);
        const reviewer = staffIds[idx % staffIds.length]!;

        // ---- Tiêu chí và kỹ năng ----
        const criteria = CRITERIA[def.tpl].map((c, i) => ({ id: detId("criterion:" + idx + ":" + i, createdAt), position: i + 1, name: c.name, weight: c.weight, category: c.category, description: c.description }));
        const reqSkills = def.req.map((n, i) => ({ skillId: people.skillIds.get(n)!, name: n, level: i === 0 ? 4 : rand.int(2, 4) }));
        const prefSkills = def.pref.map((n) => ({ skillId: people.skillIds.get(n)!, name: n, level: rand.int(2, 3) }));
        const workMode = rand.pick(["REMOTE", "HYBRID", "ONSITE"] as const);
        const location = ["Hà Nội", "TP. Hồ Chí Minh", "Đà Nẵng"][def.company % 3]!;
        const gpaFilter = idx % 6 === 0;
        const targetYears = rand.pick([[3, 4], [2, 3, 4], [], [4]]);
        const targetMajorIds = rand.chance(0.3) ? rand.sample(people.majorIds, 3) : [];
        const hoursPerWeek = rand.chance(0.7) ? rand.int(6, 15) : null;
        const ipOwnership = idx === 5 ? "SHARED" : idx === 21 ? "COMPANY" : "STUDENT";

        // ---- Đơn ứng tuyển ----
        const comp = composition(idx, def);
        const pin = DEMO_PINS[idx];
        const pinAt = pin ? comp.indexOf(pin) : -1;
        const pool = rand.shuffle(eligible.filter((s) => !gpaFilter || Number(s.gpa) >= 2.5));
        let poolPos = 0;
        const pickStudent = (): StudentSeed => pool[poolPos++]!;
        const hasSlotApps: AppSeed[] = [];
        const gradedList: { app: AppSeed; q: number; gradedAt: Date; version: number; submittedAt: Date; byGrader: { graderId: string; entries: { criterionId: string; score: number; comment: string }[] }[] }[] = [];
        const graders = company.reviewerId ? [company.reviewerId, ...(idx % 2 === 0 ? [company.ownerId] : [])] : [company.ownerId];
        const gradedTotal = comp.filter((s) => GRADED_SET.has(s)).length;
        const positions = status === "CLOSED" ? (idx % 3) + 1 : rand.int(1, 3);
        let gradedSeen = 0;
        let selectedK = 0;
        let notSelectedSeen = 0;
        const pubDate = P;

        const apps: { seed: AppSeed; row: Ins<typeof schema.applications>; versions: Date[] }[] = [];
        for (const [k, appStatus] of comp.entries()) {
            const student = pin && k === pinAt ? demoStudent : pickStudent();
            const appKey = idx + ":" + student.idx;
            // Thời điểm các sự kiện của đơn (mọi mốc đều <= hiện tại)
            const lastApply = new Date(Math.min(A!.getTime(), nowMs - 2 * HOUR));
            const appliedAt = new Date(lerp(O!.getTime() + HOUR, Math.max(O!.getTime() + HOUR, lastApply.getTime()), rand.next()));
            const wasShortlisted = ["SHORTLISTED", "SUBMITTED", "GRADED", "INTERVIEW", "SELECTED", "NOT_SELECTED", "FORFEITED"].includes(appStatus);
            const shortlistedAt = wasShortlisted
                ? new Date(lerp(Math.max(A!.getTime(), appliedAt.getTime()), Math.max(Math.max(A!.getTime(), appliedAt.getTime()), Math.min(A!.getTime() + 2 * DAY, nowMs - HOUR)), rand.next()))
                : null;
            const decideWindowEnd = Math.max(appliedAt.getTime(), Math.min(A!.getTime() + 2 * DAY, nowMs - 30 * 60_000));
            const earlyDecidedAt = new Date(lerp(appliedAt.getTime(), decideWindowEnd, 0.2 + 0.8 * rand.next()));

            const versions: Date[] = [];
            let submitted: Date | null = null;
            if (SUBMITTED_SET.has(appStatus)) {
                const from = Math.max(W!.getTime(), shortlistedAt!.getTime());
                const to = Math.max(from, Math.min(S!.getTime() - HOUR, nowMs - HOUR));
                const first = new Date(lerp(from, to, Math.sqrt(rand.next())));
                versions.push(first);
                if (rand.chance(0.2)) versions.push(new Date(lerp(first.getTime(), to, 0.5 + 0.5 * rand.next())));
                submitted = versions[versions.length - 1]!;
            }
            let gradedAt: Date | null = null;
            if (GRADED_SET.has(appStatus)) {
                gradedAt = status === "CLOSED"
                    ? new Date(S!.getTime() + (0.3 + 0.5 * rand.next()) * (P!.getTime() - S!.getTime()))
                    : new Date(lerp(S!.getTime(), nowMs - HOUR, 0.1 + 0.8 * rand.next()));
            }
            const interviewAt = pubDate ? before(add(pubDate, 1)) : null;
            const viaInterview = appStatus === "SELECTED" && selectedK++ % 2 === 0;
            let decidedAt: Date | null = null;
            let reason: string | null = null;
            if (appStatus === "REJECTED") { decidedAt = earlyDecidedAt; reason = REJECT_REASONS[(k + idx) % REJECT_REASONS.length]!; }
            else if (appStatus === "WITHDRAWN") decidedAt = earlyDecidedAt;
            else if (appStatus === "FORFEITED") { decidedAt = new Date(S!.getTime() + 10 * 60_000); reason = "Quá hạn nộp bài"; }
            else if (appStatus === "SELECTED" || appStatus === "NOT_SELECTED") {
                decidedAt = before(add(pubDate!, 3 + 2 * rand.next()));
                reason = appStatus === "NOT_SELECTED" ? "Chưa phù hợp nhất ở vòng đánh giá cuối" : null;
            }

            // Lịch sử trạng thái nhất quán với trạng thái cuối
            const steps: { to: ApplicationStatus; at: Date; actor: string | null; reason?: string }[] = [{ to: "APPLIED", at: appliedAt, actor: student.userId }];
            if (wasShortlisted) steps.push({ to: "SHORTLISTED", at: shortlistedAt!, actor: recruiter });
            if (SUBMITTED_SET.has(appStatus)) steps.push({ to: "SUBMITTED", at: submitted!, actor: student.userId });
            if (GRADED_SET.has(appStatus)) steps.push({ to: "GRADED", at: gradedAt!, actor: graders[0]! });
            if (appStatus === "INTERVIEW" || viaInterview || (appStatus === "NOT_SELECTED" && idx === 13 && notSelectedSeen === 0)) steps.push({ to: "INTERVIEW", at: interviewAt!, actor: recruiter });
            if (["REJECTED", "WITHDRAWN", "FORFEITED", "SELECTED", "NOT_SELECTED"].includes(appStatus)) {
                steps.push({ to: appStatus, at: decidedAt!, actor: appStatus === "WITHDRAWN" ? student.userId : appStatus === "FORFEITED" ? null : recruiter, reason: reason ?? undefined });
            }

            // Hết hạn lưu hồ sơ (quy tắc 16): người không được chọn và không đồng ý giữ hồ sơ
            // NOT_SELECTED đầu tiên của mỗi bài giữ đồng ý lưu hồ sơ để còn dữ liệu cho luồng phúc tra
            const retain = appStatus === "SELECTED" || (appStatus === "NOT_SELECTED" && notSelectedSeen === 0) || rand.chance(0.35);
            if (appStatus === "NOT_SELECTED") notSelectedSeen++;
            const expiresBase = appStatus === "NOT_SELECTED" ? add(decidedAt!, 5) : ["REJECTED", "WITHDRAWN", "FORFEITED"].includes(appStatus) ? decidedAt : null;
            const retentionExpiresAt = !retain && expiresBase ? add(expiresBase, retentionDays) : null;
            const purgedAt = retentionExpiresAt && retentionExpiresAt.getTime() <= nowMs - HOUR ? retentionExpiresAt : null;

            const appId = detId("application:" + appKey, appliedAt);
            const seed: AppSeed = { id: appId, ch: null as unknown as ChallengeSeed, student, status: appStatus, appliedAt, purgedAt, hadInterview: steps.some((s) => s.to === "INTERVIEW") };
            const lastAt = steps[steps.length - 1]!.at;
            const row: Ins<typeof schema.applications> = {
                id: appId, challengeId: id, studentId: student.profileId, status: appStatus, motivation: MOTIVATIONS[(k + student.idx) % MOTIVATIONS.length]!,
                profileSnapshot: purgedAt ? null : {
                    studentId: student.profileId, fullName: student.name, studentCode: student.studentCode, schoolName: "Học viện Công nghệ Bưu chính Viễn thông",
                    facultyId: people.facultyIds[student.facultyIdx], majorId: people.majorIds[student.majorIdx], yearOfStudy: student.year, gpa: student.gpa,
                    headline: student.headline, bio: student.bio, goal: student.goal, hoursPerWeek: student.hours, preferredLocation: student.location,
                    openToRemote: student.openToRemote, githubUrl: student.github, completeness: student.completeness,
                    skills: student.skills.map((s) => ({ skillId: s.skillId, name: s.name, level: s.level, evidenceUrl: s.evidenceUrl })),
                    projects: student.projects.map((p) => ({ id: p.id, kind: p.kind, title: p.title, description: p.description, url: p.url, issuer: p.issuer, skillIds: p.skillIds })),
                },
                retainConsent: retain, appliedAt, shortlistedAt, submittedAt: submitted, decidedAt, statusReason: reason,
                retentionExpiresAt, purgedAt, createdAt: appliedAt, updatedAt: lastAt,
            };
            apps.push({ seed, row, versions });

            steps.forEach((st, si) => {
                rows.history.push({
                    id: detId("history:" + appKey + ":" + si, st.at), applicationId: appId, fromStatus: si === 0 ? null : steps[si - 1]!.to, toStatus: st.to,
                    actorId: st.actor, reason: st.reason ?? null, createdAt: st.at, updatedAt: st.at,
                });
            });

            // Đồng ý (kèm phiên bản điều khoản) tại thời điểm ứng tuyển
            const consent = (type: "DATA_PROCESSING" | "RETAIN_PROFILE" | "IP_TERMS", granted: boolean, version: string) =>
                rows.consents.push({ id: detId("consent:" + appKey + ":" + type, appliedAt), userId: student.userId, applicationId: appId, type, granted, termsVersion: version, grantedAt: appliedAt, createdAt: appliedAt, updatedAt: appliedAt });
            consent("DATA_PROCESSING", true, TERMS_VERSION);
            consent("RETAIN_PROFILE", retain, TERMS_VERSION);
            consent("IP_TERMS", true, IP_TERMS_VERSION);

            if (shortlistedAt && appStatus !== "WITHDRAWN") hasSlotApps.push(seed);

            // Thông báo
            notify(recruiter, "APPLICATION_RECEIVED", "Có đơn ứng tuyển mới", student.name + " đã ứng tuyển bài toán “" + def.title + "”.", "/company/challenges/" + id, appliedAt, "app-received:" + appId);
            for (const st of steps.slice(1)) {
                if (["SHORTLISTED", "REJECTED", "FORFEITED", "INTERVIEW", "SELECTED", "NOT_SELECTED"].includes(st.to)) {
                    notify(student.userId, "APPLICATION_STATUS", "Đơn ứng tuyển: " + APPLICATION_STATUS_LABEL[st.to].label, "Bài toán “" + def.title + "” — " + (st.reason ?? "doanh nghiệp đã cập nhật trạng thái đơn của bạn."), "/student/applications/" + appId, st.at, "app-" + st.to + ":" + appId);
                }
            }
            if (submitted) notify(recruiter, "SUBMISSION_RECEIVED", "Có bài nộp mới", student.name + " đã nộp bài cho “" + def.title + "”.", "/company/challenges/" + id + "/grading", submitted, "submission:" + appId);

            // Điểm chấm
            if (GRADED_SET.has(appStatus)) {
                const q = lerp(0.92, 0.4, gradedSeen / Math.max(1, gradedTotal - 1)) + (rand.next() - 0.5) * 0.06;
                gradedSeen++;
                const byGrader = graders.map((graderId) => ({
                    graderId,
                    entries: criteria.map((c) => {
                        const raw = q * 10 + (rand.next() - 0.5) * 1.6;
                        const score = Math.min(10, Math.max(0, Math.round(raw * 2) / 2));
                        const band = score >= 7.5 ? COMMENTS_HIGH : score >= 5 ? COMMENTS_MID : COMMENTS_LOW;
                        return { criterionId: c.id, score, comment: band[(k + c.position) % band.length]! };
                    }),
                }));
                gradedList.push({ app: seed, q, gradedAt: gradedAt!, version: versions.length, submittedAt: submitted!, byGrader });
            }
        }

        // ---- Suất, số vị trí ----
        const slots = Math.max(hasSlotApps.length + rand.int(0, 3), positions, 3, comp.length ? 0 : rand.int(5, 12));
        const benefitMin = rand.pick([1_000_000, 2_000_000, 3_000_000]);

        const seed: ChallengeSeed = {
            idx, id, def, company, status, createdAt, opensAt: O, applyDeadline: A, workStartsAt: W,
            submitDeadline: S, resultsDueAt: due, publishedAt: P, workMode, location, targetMajorIds, targetYears, hoursPerWeek,
            reqSkills, prefSkills, criteria, graders, title: def.title,
        };
        for (const a of apps) { a.seed.ch = seed; world.apps.push(a.seed); rows.applications.push(a.row); }

        const text = buildChallengeText(
            { title: def.title, context: "", problem: def.summary, requirements: "", deliverables: "" },
            [...reqSkills.map((s) => ({ name: s.name, kind: "REQUIRED", level: s.level })), ...prefSkills.map((s) => ({ name: s.name, kind: "PREFERRED", level: s.level }))],
        );
        const lastEvent = cancelledAt ?? P ?? (O && opened ? O : (reviewedAt ?? submittedAt ?? createdAt));
        const challengeRow: Ins<typeof schema.challenges> = {
            id, companyId: company.id, createdBy: creator, status, title: def.title, summary: def.summary, field: "Công nghệ thông tin", position: def.position,
            workMode, location, context: "Hoạt động tại " + company.name + ". Nhóm kỹ thuật cần một giải pháp có thể áp dụng thử trong quý tới.",
            problem: def.summary, requirements: "Sinh viên nắm vững " + def.req.join(", ") + "; ưu tiên biết " + def.pref.join(", ") + ".",
            deliverables: "Mã nguồn có hướng dẫn chạy, báo cáo ngắn (tối đa 5 trang) mô tả cách tiếp cận và kết quả.",
            benefitType: rand.pick(["Trợ cấp", "Cơ hội thực tập", "Học bổng"]), benefitMin, benefitMax: benefitMin + 2_000_000,
            benefitsText: "Được mentor kèm cặp, nhận xét chi tiết và ưu tiên phỏng vấn thực tập.",
            ipOwnership, ipTermsText: ipOwnership === "STUDENT" ? "" : ipOwnership === "COMPANY" ? "Doanh nghiệp sở hữu mã nguồn của bài làm được chọn; sinh viên được dùng làm portfolio." : "Quyền sở hữu chia sẻ; sinh viên được giữ bản sao và quyền trưng bày.",
            ipTermsVersion: 1, estimatedHours: rand.int(8, 30), candidateSlots: slots, positions,
            opensAt: seed.opensAt, applyDeadline: A, workStartsAt: seed.workStartsAt, submitDeadline: seed.submitDeadline, resultsDueAt: due, resultsPublishedAt: P,
            gpaFilterEnabled: gpaFilter, minGpa: gpaFilter ? "2.50" : null, targetYears, targetMajorIds, hoursPerWeek,
            cancelReason: status === "CANCELLED" ? "Doanh nghiệp thay đổi kế hoạch tuyển dụng quý này." : null,
            criteriaLockedAt: approvedAt, contentHash: hashContent(text), version: 1, createdAt, updatedAt: lastEvent,
        };
        rows.challenges.push(challengeRow);
        for (const c of criteria) rows.criteria.push({ id: c.id, challengeId: id, position: c.position, name: c.name, description: c.description, category: c.category, weight: c.weight, createdAt, updatedAt: createdAt });
        for (const s of reqSkills) rows.challengeSkills.push({ id: detId("cskill:" + idx + ":" + s.name, createdAt), challengeId: id, skillId: s.skillId, kind: "REQUIRED", level: s.level, createdAt, updatedAt: createdAt });
        for (const s of prefSkills) rows.challengeSkills.push({ id: detId("cskill:" + idx + ":" + s.name, createdAt), challengeId: id, skillId: s.skillId, kind: "PREFERRED", level: s.level, createdAt, updatedAt: createdAt });
        world.challenges.push(seed);

        // ---- Duyệt và nhật ký vòng đời bài toán ----
        const lifecycle: { to: ChallengeStatus; at: Date; action: string; actor: string | null }[] = [{ to: "DRAFT", at: createdAt, action: "challenge.create", actor: creator }];
        if (submittedAt) lifecycle.push({ to: "PENDING_REVIEW", at: submittedAt, action: "challenge.submit", actor: creator });
        if (status === "CHANGES_REQUESTED" || status === "REJECTED") lifecycle.push({ to: status, at: reviewedAt!, action: "challenge.advance", actor: reviewer });
        if (approvedAt) lifecycle.push({ to: "APPROVED", at: approvedAt, action: "challenge.advance", actor: reviewer });
        const order: [ChallengeStatus, Date | null][] = [["OPEN", O], ["SCREENING", A], ["IN_PROGRESS", W], ["GRADING", S], ["CLOSED", P]];
        const lastIdx = status === "CANCELLED" ? 0 : order.findIndex(([s]) => s === status);
        if (approvedAt && lastIdx >= 0) for (const [s, at] of order.slice(0, lastIdx + 1)) lifecycle.push({ to: s, at: at!, action: s === "CLOSED" ? "grading.publish" : "challenge.scheduled_transition", actor: s === "CLOSED" ? recruiter : null });
        if (cancelledAt) lifecycle.push({ to: "CANCELLED", at: cancelledAt, action: "challenge.cancel", actor: company.ownerId });
        lifecycle.forEach((e, i) => audit({ actor: e.actor, action: e.action, entityType: "challenge", entityId: id, at: e.at, before: i ? { status: lifecycle[i - 1]!.to } : null, after: { status: e.to } }));

        if (reviewedAt) {
            const decision = status === "REJECTED" ? "REJECT" : status === "CHANGES_REQUESTED" ? "REQUEST_CHANGES" : "APPROVE";
            rows.reviews.push({
                id: detId("review:" + idx, reviewedAt), challengeId: id, reviewerId: reviewer, decision,
                reason: decision === "APPROVE" ? "Bài toán rõ phạm vi, tiêu chí chấm minh bạch, thời lượng hợp lý." : decision === "REJECT" ? "Bài toán yêu cầu quét hệ thống thật của doanh nghiệp, chưa bảo đảm an toàn cho sinh viên." : "Cần làm rõ sản phẩm cần nộp và giảm khối lượng công việc ước tính.",
                checklist: { clearProblem: decision !== "REQUEST_CHANGES", fairCriteria: true, reasonableWorkload: decision === "APPROVE", safeScope: decision !== "REJECT" },
                sectionComments: decision === "REQUEST_CHANGES" ? { deliverables: "Nêu rõ định dạng báo cáo và dữ liệu đầu vào." } : {}, version: 1, createdAt: reviewedAt, updatedAt: reviewedAt,
            });
            const type = decision === "APPROVE" ? "CHALLENGE_APPROVED" : decision === "REJECT" ? "CHALLENGE_REJECTED" : "CHALLENGE_CHANGES_REQUESTED";
            notify(company.ownerId, type, decision === "APPROVE" ? "Bài toán đã được duyệt" : decision === "REJECT" ? "Bài toán bị từ chối" : "Bài toán cần chỉnh sửa", "“" + def.title + "”", "/company/challenges/" + id, reviewedAt, "review:" + id);
        }
        if (submittedAt) {
            rows.snapshots.push({ id: detId("snapshot:" + idx, submittedAt), challengeId: id, version: 1, data: { title: def.title, summary: def.summary, position: def.position, criteria: criteria.map((c) => ({ name: c.name, weight: c.weight })), skills: [...def.req, ...def.pref] }, createdAt: submittedAt, updatedAt: submittedAt });
            for (const st of staffIds) notify(st, "CHALLENGE_SUBMITTED", "Bài toán chờ duyệt", company.name + " gửi “" + def.title + "”.", "/school/reviews", submittedAt, "challenge-submitted:" + id);
        }
        if (status === "OPEN" || status === "SCREENING") {
            QUESTIONS.slice(0, (idx % 2) + 1).forEach((qa, qi) => {
                const asker = people.students[1 + ((idx + qi * 7) % 40)]!;
                const askedAt = add(O!, 1 + qi);
                rows.questions.push({ id: detId("question:" + idx + ":" + qi, askedAt), challengeId: id, askerId: asker.userId, question: qa.q, answer: qa.a, answeredBy: qa.a ? company.ownerId : null, answeredAt: qa.a ? add(askedAt, 1) : null, createdAt: askedAt, updatedAt: qa.a ? add(askedAt, 1) : askedAt });
            });
        }

        // ---- Bài nộp ----
        for (const a of apps) {
            a.versions.forEach((at, vi) => {
                const handle = slugify(a.seed.student.name);
                rows.submissions.push({
                    id: detId("submission:" + a.seed.id + ":" + vi, at), applicationId: a.seed.id, version: vi + 1,
                    repoUrl: "https://github.com/" + handle + "/" + slugify(def.title).slice(0, 30),
                    demoUrl: rand.chance(0.4) ? "https://demo-" + handle + ".example" : null, videoUrl: rand.chance(0.15) ? "https://video.example/watch/" + slugify(def.title).slice(0, 12) : null,
                    notes: vi ? "Bản nộp lại: sửa lỗi xử lý ngoại lệ và bổ sung kiểm thử." : "Đã chạy được theo hướng dẫn trong README.", submittedAt: at, createdAt: at, updatedAt: at,
                });
            });
        }

        // ---- Chấm điểm, kết quả ----
        if (gradedList.length > 0) {
            const assignedAt = add(S!, 0.1);
            for (const g of graders) notify(g, "GRADING_ASSIGNED", "Bạn được giao chấm bài", "“" + def.title + "”: " + comp.filter((s) => SUBMITTED_SET.has(s)).length + " bài nộp.", "/company/challenges/" + id + "/grading", assignedAt, "assign:" + id);
        }
        for (const a of apps.filter((x) => x.seed.status === "SUBMITTED" && ["GRADING", "CLOSED"].includes(status))) {
            for (const g of graders) rows.assignments.push({ id: detId("assign:" + a.seed.id + ":" + g, S!), challengeId: id, applicationId: a.seed.id, graderId: g, status: "PENDING", finishedAt: null, createdAt: add(S!, 0.1), updatedAt: add(S!, 0.1) });
        }
        const rankInputs: { applicationId: string; total: number; perCriterion: Record<string, number>; submittedAt: Date }[] = [];
        const defsForScoring = criteria.map((c) => ({ id: c.id, weight: c.weight, position: c.position }));
        const resultByApp = new Map<string, { total: number; perCriterion: { criterionId: string; avg: number }[]; gradersCount: number }>();
        for (const g of gradedList) {
            const entries = g.byGrader.flatMap((bg) => bg.entries.map((e) => ({ criterionId: e.criterionId, graderId: bg.graderId, score: e.score })));
            const agg = aggregateScores(defsForScoring, entries);
            resultByApp.set(g.app.id, agg);
            rankInputs.push({ applicationId: g.app.id, total: agg.total, perCriterion: Object.fromEntries(agg.perCriterion.map((p) => [p.criterionId, p.avg])), submittedAt: g.submittedAt });
            g.byGrader.forEach((bg, bi) => {
                const doneAt = add(g.gradedAt, -0.02 * (bi + 1));
                rows.assignments.push({ id: detId("assign:" + g.app.id + ":" + bg.graderId, S!), challengeId: id, applicationId: g.app.id, graderId: bg.graderId, status: "DONE", finishedAt: doneAt, createdAt: add(S!, 0.1), updatedAt: doneAt });
                for (const e of bg.entries) {
                    rows.scores.push({ id: detId("score:" + g.app.id + ":" + bg.graderId + ":" + e.criterionId, doneAt), applicationId: g.app.id, criterionId: e.criterionId, graderId: bg.graderId, score: e.score.toFixed(1), comment: e.comment, submissionVersion: g.version, createdAt: doneAt, updatedAt: doneAt });
                }
                audit({ actor: bg.graderId, action: "grading.finish_assignment", entityType: "application", entityId: g.app.id, at: doneAt, after: { status: "DONE" } });
            });
        }
        const ranks = status === "CLOSED" ? new Map(rankSubmissions(rankInputs, defsForScoring).map((r) => [r.applicationId, r.rank])) : new Map<string, number>();
        for (const g of gradedList) {
            const agg = resultByApp.get(g.app.id)!;
            const publishedAt = status === "CLOSED" ? P : null;
            const band = agg.total >= 7.5 ? "Bài làm tốt, đáp ứng gần như đầy đủ yêu cầu." : agg.total >= 5 ? "Bài làm đạt yêu cầu cơ bản, còn một số điểm cần cải thiện." : "Bài làm chưa đạt đầy đủ yêu cầu; nên bổ sung kiểm thử và tài liệu.";
            rows.results.push({
                id: detId("result:" + g.app.id, g.gradedAt), applicationId: g.app.id, challengeId: id, total: agg.total.toFixed(2), rank: ranks.get(g.app.id) ?? null,
                breakdown: agg.perCriterion.map((p) => { const c = criteria.find((x) => x.id === p.criterionId)!; return { criterionId: c.id, name: c.name, weight: c.weight, category: c.category, avg: p.avg }; }),
                gradersCount: agg.gradersCount, feedback: publishedAt ? band : "", publishedAt, createdAt: g.gradedAt, updatedAt: publishedAt ?? g.gradedAt,
            });
            if (publishedAt) {
                world.published.push({ studentIdx: g.app.student.idx, total: agg.total, publishedAt, challengeIdx: idx });
                notify(g.app.student.userId, "RESULT_PUBLISHED", "Kết quả đã được công bố", "Bài toán “" + def.title + "”: " + agg.total.toFixed(2) + "/10.", "/student/applications/" + g.app.id + "/result", publishedAt, "result:" + g.app.id);
                if (g.app.status === "NOT_SELECTED") appealCandidates.push(g.app);
            }
        }

        // ---- Phỏng vấn và phúc tra (chỉ bài CLOSED) ----
        if (status === "CLOSED") {
            const interviewApp = apps.find((a) => a.seed.status === "INTERVIEW")!.seed;
            const istatus = INTERVIEW_CYCLE[closedOrder % INTERVIEW_CYCLE.length]!;
            const when = new Date(add(now, idx === 0 ? 3 : rand.int(2, 9)).setUTCHours(2 + rand.int(0, 6), 0, 0, 0));
            const proposedAt = before(add(P!, 1));
            rows.interviews.push({
                id: detId("interview:" + interviewApp.id, proposedAt), applicationId: interviewApp.id, scheduledAt: when, durationMinutes: 45,
                location: idx % 2 === 0 ? "Trực tuyến qua Google Meet (liên kết gửi qua email)" : "Văn phòng " + company.name + ", " + location,
                status: istatus, studentNote: istatus === "RESCHEDULE_REQUESTED" ? "Em xin đổi sang buổi chiều vì trùng lịch thi giữa kỳ." : null, createdAt: proposedAt, updatedAt: proposedAt,
            });
            audit({ actor: recruiter, action: "interview.propose", entityType: "application", entityId: interviewApp.id, at: proposedAt, after: { scheduledAt: when.toISOString() } });
            notify(interviewApp.student.userId, "INTERVIEW", "Lịch phỏng vấn mới", "“" + def.title + "”: " + when.toISOString().slice(0, 10) + ".", "/student/interviews", proposedAt, "interview:" + interviewApp.id);
            // Phỏng vấn đã xong cho một nửa số người được chọn; một lịch đã hủy ở bài 13
            for (const a of apps.filter((x) => x.seed.status === "SELECTED" && x.seed.hadInterview)) {
                const at = before(add(P!, 2));
                rows.interviews.push({ id: detId("interview:" + a.seed.id, at), applicationId: a.seed.id, scheduledAt: at, durationMinutes: 30, location: "Trực tuyến qua Google Meet", status: "DONE", studentNote: null, createdAt: add(at, -1), updatedAt: at });
                audit({ actor: recruiter, action: "interview.done", entityType: "application", entityId: a.seed.id, at });
            }
            if (idx === 13) {
                const cancelled = apps.find((x) => x.seed.status === "NOT_SELECTED")!.seed;
                const at = before(add(P!, 2));
                rows.interviews.push({ id: detId("interview:" + cancelled.id, at), applicationId: cancelled.id, scheduledAt: at, durationMinutes: 30, location: "Trực tuyến qua Google Meet", status: "CANCELLED", studentNote: "Em báo bận vì lịch thi.", createdAt: add(at, -1), updatedAt: at });
                audit({ actor: cancelled.student.userId, action: "interview.cancel", entityType: "application", entityId: cancelled.id, at });
            }
            // 2-3 phúc tra mỗi bài CLOSED; ứng viên đầu tiên của các bài gốc giữ trạng thái cố định cho tài khoản demo.
            const candidates = appealCandidates.filter((a) => a.ch.idx === idx).slice(0, 2 + (idx % 2));
            for (const [ci, candidate] of candidates.entries()) {
                const appealStatus = (ci === 0 ? APPEAL_STATUS_BY_CHALLENGE[idx] : undefined) ?? APPEAL_CYCLE[appealSeq++ % APPEAL_CYCLE.length]!;
                const createdAtA = before(add(P!, 1));
                const replied = appealStatus !== "OPEN";
                const resolved = appealStatus.startsWith("RESOLVED");
                const resolvedAt = resolved ? before(add(createdAtA, 3)) : null;
                rows.appeals.push({
                    id: detId("appeal:" + candidate.id, createdAtA), applicationId: candidate.id, challengeId: id,
                    reason: "Em đề nghị xem lại điểm tiêu chí kiểm thử vì bài nộp đã có bộ test tự động kèm báo cáo độ bao phủ.",
                    status: appealStatus, companyReply: replied ? "Doanh nghiệp đã xem lại bài làm: phần kiểm thử chưa bao phủ các trường hợp biên của đề bài." : null,
                    resolution: resolved ? (appealStatus === "RESOLVED_ADJUSTED" ? "Nhà trường đồng ý điều chỉnh điểm tiêu chí kiểm thử thêm 1,0 điểm." : "Nhà trường giữ nguyên điểm sau khi đối chiếu bài làm và nhận xét.") : null,
                    resolvedBy: resolved ? staffIds[0]! : null, resolvedAt, createdAt: createdAtA, updatedAt: resolvedAt ?? createdAtA,
                });
                audit({ actor: candidate.student.userId, action: "appeal.submit", entityType: "appeal", entityId: candidate.id, at: createdAtA });
                if (replied) audit({ actor: recruiter, action: "appeal.reply", entityType: "appeal", entityId: candidate.id, at: add(createdAtA, 0.5) });
                if (resolved) audit({ actor: staffIds[0]!, action: "appeal.resolve", entityType: "appeal", entityId: candidate.id, at: resolvedAt! });
                for (const st of staffIds) notify(st, "APPEAL", "Yêu cầu phúc tra mới", "Bài toán “" + def.title + "”.", "/school/appeals", createdAtA, "appeal:" + candidate.id);
            }
            closedOrder++;
        }
        if (status === "GRADING" && due && due.getTime() < nowMs) {
            for (const u of [company.ownerId, ...staffIds]) notify(u, "RESULT_OVERDUE", "Quá hạn công bố kết quả", "“" + def.title + "” đã quá hạn công bố kết quả 14 ngày.", u === company.ownerId ? "/company/challenges/" + id : "/school/monitoring", due, "overdue:" + id + ":" + u);
        }
    }

    // ---- Nhật ký cho đơn ứng tuyển (từ lịch sử trạng thái) ----
    const actionByStatus: Partial<Record<ApplicationStatus, string>> = {
        APPLIED: "application.apply", SHORTLISTED: "application.shortlist", REJECTED: "application.reject", WITHDRAWN: "application.withdraw",
        SUBMITTED: "submission.submit", INTERVIEW: "interview.propose", SELECTED: "grading.select", NOT_SELECTED: "grading.select", FORFEITED: "challenge.scheduled_transition",
    };
    for (const h of rows.history) {
        const action = actionByStatus[h.toStatus];
        if (!action) continue;
        audit({ actor: h.actorId ?? null, action, entityType: "application", entityId: h.applicationId, at: h.createdAt as Date, before: h.fromStatus ? { status: h.fromStatus } : null, after: { status: h.toStatus } });
    }
    for (const a of world.apps) if (a.purgedAt) audit({ actor: null, action: "application.purge_expired", entityType: "application", entityId: a.id, at: a.purgedAt });
    return world;
}
