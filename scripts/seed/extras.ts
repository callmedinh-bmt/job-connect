import type { schema } from "@/lib/db";
import { buildMatchExplanation } from "@/modules/matching/explain";
import type { MatchComponents } from "@/modules/matching/schema";
import { combineFit, conditionsScore, evidenceRate, potentialScore, skillMatch, type FitParts } from "@/modules/matching/score";
import { hashContent } from "@/modules/matching/text";
import type { AuditEvt, ChallengeSeed, NoteEvt, World } from "./challenges";
import { TERMS_VERSION } from "./challenges";
import type { People, StudentSeed } from "./people";
import { DAY, HOUR, Rand, detId } from "./util";

type Ins<T extends { $inferInsert: unknown }> = T["$inferInsert"];

export const MATCH_MODEL_VERSION = "seed-no-embedding";
export const MATCH_ALGORITHM_VERSION = 1;

export interface Extras {
    matchScores: Ins<typeof schema.matchScores>[];
    consents: Ins<typeof schema.consents>[];
    notifications: Ins<typeof schema.notifications>[];
    preferences: Ins<typeof schema.notificationPreferences>[];
    bookmarks: Ins<typeof schema.bookmarks>[];
    violations: Ins<typeof schema.violationReports>[];
    feedback: Ins<typeof schema.matchFeedback>[];
    algorithmVersions: Ins<typeof schema.algorithmVersions>[];
    auditLogs: Ins<typeof schema.auditLogs>[];
}

/**
 * Điểm phù hợp cho một cặp (bài toán, sinh viên) bằng đúng các hàm thuần của module matching.
 * Thành phần nội dung (ngữ nghĩa) cần embedding thật nên để null: combineFit tự bỏ và chia lại trọng số theo quy tắc 5A.
 * Worker sẽ tính lại có thành phần này khi model được tải.
 */
function computeMatch(ch: ChallengeSeed, st: StudentSeed, people: People, world: World, at: Date) {
    const have = st.skills.map((s) => ({ skillId: s.skillId, level: s.level, proven: s.proven }));
    const req = skillMatch(ch.reqSkills, have);
    const pref = skillMatch(ch.prefSkills, have);
    const cond = conditionsScore({
        challenge: { majorIds: ch.targetMajorIds, years: ch.targetYears, hoursPerWeek: ch.hoursPerWeek, workMode: ch.workMode, location: ch.location },
        student: { majorId: people.majorIds[st.majorIdx]!, year: st.year, hoursPerWeek: st.hours, location: st.location, openToRemote: st.openToRemote },
    });
    const parts: FitParts = { required: req.score, content: null, preferred: pref.score, conditions: cond };
    const combined = combineFit(parts);
    const previous = st.shareResults ? world.published.filter((p) => p.studentIdx === st.idx && p.challengeIdx !== ch.idx && p.publishedAt.getTime() < at.getTime()) : [];
    const previousAvg100 = previous.length ? (previous.reduce((s, p) => s + p.total, 0) / previous.length) * 10 : null;
    const ev = evidenceRate(ch.reqSkills.map((s) => s.skillId), st.skills.filter((s) => s.proven).map((s) => s.skillId));
    const pot = potentialScore({ fit: combined.score, previousAvg100, evidence: ev });
    const components: MatchComponents = {
        required: req.score === null ? null : Math.round(req.score), content: null, preferred: pref.score === null ? null : Math.round(pref.score),
        conditions: cond === null ? null : Math.round(cond),
    };
    const nameOf = (id: string) => people.skillNames.get(id) ?? id;
    const explanation = buildMatchExplanation({
        components, effectiveWeights: combined.effectiveWeights,
        matchedSkills: [...new Set([...req.matched, ...pref.matched])].map(nameOf), missingSkills: req.missing.map(nameOf),
        missingData: ["Thêm CV", ...(st.projects.length === 0 ? ["Thêm ít nhất 1 dự án"] : [])],
        potential: { used: pot.used, unused: pot.unused, previousAvg: previousAvg100 === null ? null : Number((previousAvg100 / 10).toFixed(2)), previousCount: previous.length, evidenceRate: ev === null ? null : Math.round(ev) },
    });
    const inputHash = hashContent(JSON.stringify({ c: ch.id, s: st.profileId, skills: have.map((h) => [h.skillId, h.level, h.proven]), v: MATCH_ALGORITHM_VERSION, m: MATCH_MODEL_VERSION }));
    return { fit: combined.score, potential: pot.score, components, explanation, inputHash };
}

export function buildExtras(now: Date, people: People, world: World): Extras {
    const rand = new Rand(31337);
    const nowMs = now.getTime();
    const out: Extras = { matchScores: [], consents: [], notifications: [], preferences: [], bookmarks: [], violations: [], feedback: [], algorithmVersions: [], auditLogs: [] };
    const notes: NoteEvt[] = [...world.notes];
    const audits: AuditEvt[] = [...world.audits];
    const demo = people.students[0]!;

    // Điểm AI lúc ứng tuyển (SNAPSHOT) cho đơn còn dữ liệu, và điểm hiện tại (LIVE) cho bài đang mở
    for (const a of world.apps) {
        if (a.purgedAt) continue;
        const m = computeMatch(a.ch, a.student, people, world, a.appliedAt);
        out.matchScores.push({
            id: detId("match:snap:" + a.id, a.appliedAt), challengeId: a.ch.id, studentId: a.student.profileId, applicationId: a.id, kind: "SNAPSHOT",
            fitScore: m.fit, potentialScore: m.potential, components: m.components, explanation: m.explanation, algorithmVersion: MATCH_ALGORITHM_VERSION,
            modelVersion: MATCH_MODEL_VERSION, inputHash: m.inputHash, computedAt: a.appliedAt, createdAt: a.appliedAt, updatedAt: a.appliedAt,
        });
    }
    const openish = world.challenges.filter((c) => c.status === "OPEN" || c.status === "APPROVED");
    for (const ch of openish) {
        for (const st of people.students.filter((s) => s.eligible)) {
            const at = new Date(nowMs - rand.int(1, 40) * HOUR);
            const m = computeMatch(ch, st, people, world, at);
            out.matchScores.push({
                id: detId("match:live:" + ch.id + ":" + st.idx, at), challengeId: ch.id, studentId: st.profileId, applicationId: null, kind: "LIVE",
                fitScore: m.fit, potentialScore: m.potential, components: m.components, explanation: m.explanation, algorithmVersion: MATCH_ALGORITHM_VERSION,
                modelVersion: MATCH_MODEL_VERSION, inputHash: m.inputHash, computedAt: at, createdAt: at, updatedAt: at,
            });
        }
    }

    // Đồng ý ở cấp hồ sơ
    for (const st of people.students) {
        const at = st.createdAt;
        const c = (type: "DATA_PROCESSING" | "SHARE_PREVIOUS_RESULTS" | "AI_SCORE_VISIBLE", granted: boolean) =>
            out.consents.push({ id: detId("consent:profile:" + st.idx + ":" + type, at), userId: st.userId, applicationId: null, type, granted, termsVersion: TERMS_VERSION, grantedAt: at, createdAt: at, updatedAt: at });
        c("DATA_PROCESSING", true);
        c("SHARE_PREVIOUS_RESULTS", st.shareResults);
        c("AI_SCORE_VISIBLE", st.aiVisible);
    }

    // Đăng ký, xác minh
    for (const u of people.rows.users) audits.push({ actor: u.id ?? null, action: "identity.register", entityType: "user", entityId: u.id!, at: u.createdAt as Date, after: { role: u.role } });
    const notify = (userId: string, type: NoteEvt["type"], title: string, body: string, link: string, at: Date, key: string) => notes.push({ userId, type, title, body, link, at, key });
    for (const c of people.companies) {
        const reviewer = people.staff[c.idx % people.staff.length]!.id;
        audits.push({ actor: c.ownerId, action: "company.request_verification", entityType: "company", entityId: c.id, at: c.createdAt });
        if (c.status === "PENDING") continue;
        const at = new Date(c.createdAt.getTime() + 2 * DAY);
        audits.push({ actor: reviewer, action: c.status === "VERIFIED" ? "company.verify" : "company.reject", entityType: "company", entityId: c.id, at, before: { status: "PENDING" }, after: { status: c.status } });
        notify(c.ownerId, "COMPANY_VERIFICATION", c.status === "VERIFIED" ? "Doanh nghiệp đã được xác minh" : "Hồ sơ doanh nghiệp bị từ chối", c.name, "/company/profile", at, "company-verification:" + c.id);
    }
    for (const p of people.rows.profiles) {
        if (!p.verifiedAt || !p.verifiedBy) continue;
        const st = people.students.find((s) => s.profileId === p.id)!;
        audits.push({ actor: p.verifiedBy, action: "student.verify", entityType: "student_profile", entityId: p.id!, at: p.verifiedAt, after: { verified: true } });
        notify(st.userId, "STUDENT_VERIFICATION", "Hồ sơ đã được nhà trường xác minh", "Bạn có thể ứng tuyển các bài toán đang mở.", "/student/profile", p.verifiedAt, "student-verified:" + st.idx);
    }
    for (const st of people.students.filter((s) => !s.verified)) notify(st.userId, "STUDENT_VERIFICATION", "Hồ sơ đang chờ xác minh", "Nhà trường sẽ xác nhận mã sinh viên của bạn trong thời gian sớm nhất.", "/student/profile", new Date(st.createdAt.getTime() + DAY), "student-pending:" + st.idx);

    // Nhắc hạn cho sinh viên demo ở các bài còn hạn
    for (const a of world.apps.filter((x) => x.student.idx === 0 && x.status === "SHORTLISTED" && x.ch.submitDeadline)) {
        notify(demo.userId, "DEADLINE_REMINDER", "Sắp đến hạn nộp bài", "“" + a.ch.title + "” còn dưới 10 ngày để nộp.", "/student/workspace", new Date(nowMs - 6 * HOUR), "deadline:" + a.id);
    }

    // Lưu trang, báo cáo vi phạm, phản hồi điểm AI
    const bookmarkable = world.challenges.filter((c) => ["OPEN", "APPROVED", "SCREENING"].includes(c.status));
    for (const st of people.students.filter((s) => s.eligible)) {
        const picks = st.idx === 0 ? world.challenges.filter((c) => [2, 3, 16, 21, 23].includes(c.idx)) : rand.sample(bookmarkable, rand.int(2, 4));
        for (const c of picks) {
            const at = new Date(nowMs - rand.int(1, 8 * 24) * HOUR);
            out.bookmarks.push({ userId: st.userId, challengeId: c.id, createdAt: at, updatedAt: at });
        }
    }
    const visibleIdx = world.challenges.filter((c) => !["DRAFT", "PENDING_REVIEW", "CHANGES_REQUESTED", "REJECTED"].includes(c.status)).map((c) => c.idx);
    const REPORT_REASONS = ["Mô tả bài toán chưa nêu rõ phạm vi công việc.", "Khối lượng ước tính thấp hơn nhiều so với yêu cầu thực tế.", "Thông tin quyền sở hữu bài làm chưa rõ ràng.", "Doanh nghiệp phản hồi câu hỏi quá chậm.", "Tiêu chí chấm điểm khác với mô tả ban đầu."];
    const generatedReports = Array.from({ length: 42 }, (_, k) => {
        const status = (["OPEN", "RESOLVED", "DISMISSED"] as const)[k % 3]!;
        return {
            ch: visibleIdx[(k * 3 + 1) % visibleIdx.length]!, student: 1 + ((k * 7) % 80), reason: REPORT_REASONS[k % REPORT_REASONS.length]!, status,
            resolution: status === "OPEN" ? null : status === "RESOLVED" ? "Nhà trường đã trao đổi và doanh nghiệp đã bổ sung thông tin." : "Đã đối chiếu nội dung, không có dấu hiệu vi phạm.",
        };
    });
    const reports: { ch: number; student: number; reason: string; status: "OPEN" | "RESOLVED" | "DISMISSED"; resolution: string | null }[] = [
        { ch: 15, student: 10, reason: "Mô tả bài toán yêu cầu làm sản phẩm thật nhưng không nêu rõ quyền sở hữu bài làm.", status: "OPEN", resolution: null },
        { ch: 12, student: 11, reason: "Kết quả công bố chậm hơn thời hạn cam kết.", status: "RESOLVED", resolution: "Nhà trường đã nhắc doanh nghiệp; kết quả được công bố bổ sung." },
        { ch: 27, student: 12, reason: "Tiêu đề bài toán gây hiểu nhầm về mức hỗ trợ.", status: "DISMISSED", resolution: "Đã đối chiếu nội dung, tiêu đề phù hợp với phần mô tả." },
        ...generatedReports,
    ];
    for (const [n, r] of reports.entries()) {
        const at = new Date(nowMs - (3 + (n % 40)) * DAY);
        out.violations.push({ id: detId("report:" + n, at), reporterId: people.students[r.student]!.userId, challengeId: world.challenges[r.ch]!.id, reason: r.reason, status: r.status, resolution: r.resolution, createdAt: at, updatedAt: at });
        audits.push({ actor: people.students[r.student]!.userId, action: "violation_report.create", entityType: "violation_report", entityId: detId("report:" + n, at), at });
        for (const s of people.staff) notify(s.id, "SYSTEM", "Báo cáo vi phạm mới", r.reason, "/school/reports", at, "report:" + n);
    }
    [{ ch: 2, student: 3, msg: "Điểm phù hợp thấp dù em có 2 dự án React và TypeScript trong hồ sơ.", status: "OPEN" as const },
     { ch: 16, student: 5, msg: "Em ở Hà Nội nhưng điều kiện địa điểm bị tính 0 điểm.", status: "REVIEWED" as const },
     { ch: 3, student: 8, msg: "Kỹ năng Pandas của em có link chứng minh nhưng vẫn bị tính tự khai.", status: "OPEN" as const },
     ...Array.from({ length: 42 }, (_, k) => ({
        ch: visibleIdx[(k * 5 + 2) % visibleIdx.length]!, student: 1 + ((k * 11) % 80),
        msg: ["Điểm phù hợp thấp dù hồ sơ có dự án liên quan.", "Điều kiện địa điểm bị tính sai so với nơi em ở.", "Kỹ năng đã có link chứng minh nhưng vẫn bị tính tự khai.", "Điểm tiềm năng chưa phản ánh kết quả các bài trước."][k % 4]!,
        status: (k % 3 === 1 ? "REVIEWED" : "OPEN") as "OPEN" | "REVIEWED",
     }))].forEach((f, i) => {
        const at = new Date(nowMs - (i + 2) * DAY);
        const st = people.students[f.student]!;
        out.feedback.push({ id: detId("feedback:" + i, at), userId: st.userId, challengeId: world.challenges[f.ch]!.id, studentId: st.profileId, message: f.msg, status: f.status, createdAt: at, updatedAt: at });
        for (const s of people.staff) notify(s.id, "AI_FEEDBACK", "Phản hồi điểm AI chưa đúng", f.msg, "/school/ai", at, "ai-feedback:" + i);
    });

    out.preferences.push(
        { userId: demo.userId, type: "DEADLINE_REMINDER", email: false, inApp: true, createdAt: demo.createdAt, updatedAt: demo.createdAt },
        { userId: demo.userId, type: "RESULT_PUBLISHED", email: true, inApp: true, createdAt: demo.createdAt, updatedAt: demo.createdAt },
    );
    const t0 = new Date(nowMs - 205 * DAY);
    out.algorithmVersions.push({ id: detId("algorithm:1", t0), version: 1, weights: { required: 45, content: 25, preferred: 15, conditions: 15 }, reason: "Phiên bản ban đầu theo đặc tả mục 5A (dữ liệu mẫu).", createdBy: null, createdAt: t0, updatedAt: t0 });

    // Thông báo: đã đọc nếu cũ, một phần còn chưa đọc nếu mới
    const seenKeys = new Set<string>();
    for (const n of notes) {
        const k = n.userId + "|" + n.key;
        if (seenKeys.has(k)) continue;
        seenKeys.add(k);
        const old = nowMs - n.at.getTime() > 6 * DAY;
        const readAt = old || rand.chance(0.35) ? new Date(Math.min(nowMs - 60_000, n.at.getTime() + rand.int(1, 20) * HOUR)) : null;
        out.notifications.push({ id: detId("note:" + k, n.at), userId: n.userId, type: n.type, title: n.title, body: n.body, link: n.link, dedupeKey: n.key, readAt, createdAt: n.at, updatedAt: n.at });
    }

    const dup = new Map<string, number>();
    for (const e of audits) {
        const base = e.action + "|" + e.entityId + "|" + e.at.getTime();
        const nth = dup.get(base) ?? 0;
        dup.set(base, nth + 1);
        out.auditLogs.push({
            id: detId("audit:" + base + "|" + nth, e.at), actorId: e.actor, action: e.action, entityType: e.entityType, entityId: e.entityId,
            before: e.before ?? null, after: e.after ?? null, requestId: "seed", createdAt: e.at,
        });
    }
    return out;
}
