import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, ne } from "drizzle-orm";
import { Briefcase01, Building07, Clock, MarkerPin01, ShieldTick, Users01 } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { ApplyPanel } from "@/components/challenge/apply-panel";
import { AttachmentList } from "@/components/challenge/attachment-list";
import { ChallengeDetailActions } from "@/components/challenge/challenge-detail-actions";
import { CriteriaTable } from "@/components/challenge/criteria-table";
import { FitPanel } from "@/components/challenge/fit-panel";
import { QuestionBoard } from "@/components/challenge/question-board";
import { sanitizeChallengeHtml } from "@/components/challenge/sanitize";
import {
    formatBenefitRange,
    type ChallengeAttachmentItem,
    type ChallengeCriterionItem,
    type ChallengeMatchData,
    type ChallengeQuestionItem,
    type StudentApplyEligibility,
} from "@/components/challenge/types";
import { StatusBadge } from "@/components/shared/status-badge";
import { Timeline, type TimelineItem } from "@/components/shared/timeline";
import { db, schema } from "@/lib/db";
import { formatDate, timeLeft } from "@/lib/datetime";
import { getActor } from "@/lib/session";
import { getChallengeDetail } from "@/modules/challenge/queries";
import type { ChallengeStatus, IpOwnership, SkillKind, WorkMode } from "@/modules/common/enums";
import { AppError } from "@/modules/common/errors";
import { IP_LABEL, WORK_MODE_LABEL } from "@/modules/common/labels";
import { getSetting } from "@/modules/common/settings";
import type { MatchComponents, MatchExplanation } from "@/modules/matching/schema";

interface PageProps {
    params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { id } = await params;
    const actor = await getActor();
    try {
        const detail = await getChallengeDetail(actor, id);
        return {
            title: String(detail.title ?? "Chi tiết bài toán"),
            description: String(detail.summary ?? "Chi tiết bài toán tuyển dụng trên JobConnect."),
        };
    } catch {
        return { title: "Không tìm thấy bài toán" };
    }
}

export default async function ChallengeDetailPage({ params }: PageProps) {
    const { id } = await params;
    const actor = await getActor();

    let detail: Record<string, unknown>;
    try {
        detail = await getChallengeDetail(actor, id);
    } catch (err) {
        if (err instanceof AppError && err.code === "NOT_FOUND") {
            notFound();
        }
        throw err;
    }

    const company = detail.company as {
        id: string;
        name: string;
        slug: string;
        logoUrl: string | null;
        industry: string;
        size: string;
        status: string;
    };

    const skills = (detail.skills as {
        id: string;
        skillId: string;
        name: string;
        slug: string;
        category: string;
        kind: SkillKind;
        level: number;
    }[]) ?? [];

    const criteria: ChallengeCriterionItem[] = ((detail.criteria as Record<string, unknown>[]) ?? []).map((c) => ({
        id: String(c.id),
        position: Number(c.position),
        name: String(c.name),
        description: String(c.description ?? ""),
        category: String(c.category ?? "Chung"),
        weight: Number(c.weight),
    }));

    const attachments: ChallengeAttachmentItem[] = ((detail.attachments as Record<string, unknown>[]) ?? []).map((a) => ({
        id: String(a.id),
        fileName: String(a.fileName),
        mime: String(a.mime),
        size: Number(a.size),
        createdAt: new Date(a.createdAt as string | Date).toISOString(),
    }));

    const questions: ChallengeQuestionItem[] = ((detail.questions as Record<string, unknown>[]) ?? []).map((q) => ({
        id: String(q.id),
        question: String(q.question),
        answer: q.answer ? String(q.answer) : null,
        answeredAt: q.answeredAt ? new Date(q.answeredAt as string | Date).toISOString() : null,
        createdAt: new Date(q.createdAt as string | Date).toISOString(),
        askerName: String(q.askerName ?? "Thành viên"),
    }));

    const rawMatch = detail.match as {
        fitScore: number;
        components: MatchComponents;
        explanation: MatchExplanation;
        computedAt: Date | string;
    } | null;

    const matchData: ChallengeMatchData | null = rawMatch
        ? {
              fitScore: Number(rawMatch.fitScore),
              components: rawMatch.components,
              explanation: rawMatch.explanation,
              computedAt: new Date(rawMatch.computedAt).toISOString(),
          }
        : null;

    const field = String(detail.field ?? "");
    const status = detail.status as ChallengeStatus;
    const workMode = detail.workMode as WorkMode;
    const ipOwnership = detail.ipOwnership as IpOwnership;

    // Nạp song song: bài toán tương tự + cài đặt + dữ liệu ứng tuyển cho sinh viên
    const isStudent = actor?.role === "STUDENT" && Boolean(actor.studentId);
    const [similarRows, matchEnabled, minCompleteness, termsVersion, studentProfileRows, studentCvRows, existingAppRows] =
        await Promise.all([
            db
                .select({
                    id: schema.challenges.id,
                    title: schema.challenges.title,
                    field: schema.challenges.field,
                    workMode: schema.challenges.workMode,
                    applyDeadline: schema.challenges.applyDeadline,
                    benefitType: schema.challenges.benefitType,
                    benefitMin: schema.challenges.benefitMin,
                    benefitMax: schema.challenges.benefitMax,
                    companyName: schema.companies.name,
                })
                .from(schema.challenges)
                .innerJoin(schema.companies, eq(schema.challenges.companyId, schema.companies.id))
                .where(
                    and(
                        eq(schema.challenges.status, "OPEN"),
                        eq(schema.challenges.field, field),
                        ne(schema.challenges.id, id),
                    ),
                )
                .orderBy(desc(schema.challenges.createdAt))
                .limit(4),
            getSetting("match.enabled"),
            getSetting("profile.minCompleteness"),
            getSetting("terms.version"),
            isStudent && actor?.studentId
                ? db
                      .select({
                          verifiedAt: schema.studentProfiles.verifiedAt,
                          completeness: schema.studentProfiles.completeness,
                          gpa: schema.studentProfiles.gpa,
                          aiScoreVisible: schema.studentProfiles.aiScoreVisible,
                      })
                      .from(schema.studentProfiles)
                      .where(eq(schema.studentProfiles.id, actor.studentId))
                      .limit(1)
                : Promise.resolve([]),
            isStudent && actor?.studentId
                ? db
                      .select({
                          id: schema.studentCvs.id,
                          title: schema.studentCvs.label,
                          fileName: schema.studentCvs.fileName,
                          isDefault: schema.studentCvs.isDefault,
                      })
                      .from(schema.studentCvs)
                      .where(eq(schema.studentCvs.studentId, actor.studentId))
                      .orderBy(desc(schema.studentCvs.isDefault), desc(schema.studentCvs.createdAt))
                : Promise.resolve([]),
            isStudent && actor?.studentId
                ? db
                      .select({
                          id: schema.applications.id,
                          status: schema.applications.status,
                          appliedAt: schema.applications.appliedAt,
                      })
                      .from(schema.applications)
                      .where(
                          and(
                              eq(schema.applications.challengeId, id),
                              eq(schema.applications.studentId, actor.studentId),
                          ),
                      )
                      .limit(1)
                : Promise.resolve([]),
        ]);

    const studentProfile = studentProfileRows[0];
    const studentEligibility: StudentApplyEligibility | null =
        isStudent && studentProfile
            ? {
                  isVerified: Boolean(studentProfile.verifiedAt),
                  completeness: studentProfile.completeness,
                  minCompleteness,
                  gpa: studentProfile.gpa != null ? Number(studentProfile.gpa) : null,
                  existingApplication: existingAppRows[0]
                      ? {
                            id: existingAppRows[0].id,
                            status: existingAppRows[0].status,
                            appliedAt: existingAppRows[0].appliedAt.toISOString(),
                        }
                      : null,
                  cvs: studentCvRows,
                  termsVersion,
              }
            : null;

    const aiStatus: "ready" | "computing" | "disabled" =
        !matchEnabled || (studentProfile && !studentProfile.aiScoreVisible)
            ? "disabled"
            : matchData
              ? "ready"
              : "computing";

    // Làm sạch nội dung HTML của doanh nghiệp trước khi hiển thị
    const contextHtml = sanitizeChallengeHtml(detail.context as string);
    const problemHtml = sanitizeChallengeHtml(detail.problem as string);
    const requirementsHtml = sanitizeChallengeHtml(detail.requirements as string);
    const deliverablesHtml = sanitizeChallengeHtml(detail.deliverables as string);
    const benefitsHtml = sanitizeChallengeHtml(detail.benefitsText as string);
    const ipTermsHtml = sanitizeChallengeHtml(detail.ipTermsText as string);

    // Mốc thời gian
    const timelineItems: TimelineItem[] = [];
    if (detail.opensAt) {
        timelineItems.push({ id: "opens", title: "Mở nhận đơn", at: new Date(detail.opensAt as string | Date).toISOString() });
    }
    if (detail.applyDeadline) {
        timelineItems.push({ id: "apply-deadline", title: "Hạn nộp đơn ứng tuyển", at: new Date(detail.applyDeadline as string | Date).toISOString() });
    }
    if (detail.workStartsAt) {
        timelineItems.push({ id: "work-starts", title: "Bắt đầu làm bài", at: new Date(detail.workStartsAt as string | Date).toISOString() });
    }
    if (detail.submitDeadline) {
        timelineItems.push({ id: "submit-deadline", title: "Hạn nộp bài làm", at: new Date(detail.submitDeadline as string | Date).toISOString() });
    }
    if (detail.resultsDueAt) {
        timelineItems.push({ id: "results-due", title: "Hạn công bố kết quả", at: new Date(detail.resultsDueAt as string | Date).toISOString() });
    }
    if (detail.resultsPublishedAt) {
        timelineItems.push({ id: "results-published", title: "Đã công bố kết quả", at: new Date(detail.resultsPublishedAt as string | Date).toISOString() });
    }

    const requiredSkills = skills.filter((s) => s.kind === "REQUIRED");
    const preferredSkills = skills.filter((s) => s.kind === "PREFERRED");

    const applyDeadlineIso = detail.applyDeadline ? new Date(detail.applyDeadline as string | Date).toISOString() : null;
    const applyDeadlinePassed = applyDeadlineIso ? timeLeft(applyDeadlineIso) === "đã quá hạn" : false;

    return (
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <nav aria-label="Đường dẫn" className="mb-5 flex flex-wrap items-center gap-2 text-xs text-tertiary">
                <Link href="/challenges" className="hover:text-brand-secondary">
                    Bài toán
                </Link>
                <span aria-hidden="true">/</span>
                <span className="truncate font-medium text-primary">{String(detail.title)}</span>
            </nav>

            <header className="mb-6 flex flex-col gap-4 rounded-xl border border-secondary bg-primary p-6">
                <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
                    <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge kind="challenge" status={status} size="sm" />
                            <Badge size="sm" type="color" color="gray">
                                {field}
                            </Badge>
                            {Boolean(detail.position) && (
                                <span className="text-xs text-tertiary">Vị trí: {String(detail.position)}</span>
                            )}
                        </div>
                        <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-primary sm:text-3xl">
                            {String(detail.title)}
                        </h1>
                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-secondary">
                            <Link
                                href={`/companies/${company.slug}`}
                                className="inline-flex items-center gap-1.5 font-medium text-primary transition hover:text-brand-secondary"
                            >
                                <Building07 className="size-4 text-fg-quaternary" aria-hidden="true" />
                                {company.name}
                            </Link>
                            <span className="inline-flex items-center gap-1 text-tertiary">
                                <Briefcase01 className="size-4 text-fg-quaternary" aria-hidden="true" />
                                {WORK_MODE_LABEL[workMode]}
                            </span>
                            {Boolean(detail.location) && (
                                <span className="inline-flex items-center gap-1 text-tertiary">
                                    <MarkerPin01 className="size-4 text-fg-quaternary" aria-hidden="true" />
                                    {String(detail.location)}
                                </span>
                            )}
                        </div>
                    </div>

                    <ChallengeDetailActions
                        challengeId={id}
                        initialBookmarked={Boolean(detail.bookmarked)}
                        actorRole={actor?.role ?? null}
                    />
                </div>

                {Boolean(detail.summary) && (
                    <p className="max-w-3xl text-sm leading-relaxed text-secondary">{String(detail.summary)}</p>
                )}

                <dl className="grid grid-cols-2 gap-4 border-t border-secondary pt-4 text-sm sm:grid-cols-4">
                    <div>
                        <dt className="text-xs text-tertiary">Quyền lợi</dt>
                        <dd className="mt-0.5 font-semibold text-primary">
                            {formatBenefitRange(
                                String(detail.benefitType ?? ""),
                                detail.benefitMin != null ? Number(detail.benefitMin) : null,
                                detail.benefitMax != null ? Number(detail.benefitMax) : null,
                            )}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-xs text-tertiary">Tuyển dụng & Suất làm bài</dt>
                        <dd className="tabular mt-0.5 flex items-center gap-1.5 font-semibold text-primary">
                            <Users01 className="size-4 text-fg-quaternary" aria-hidden="true" />
                            {Number(detail.positions)} vị trí · {Number(detail.candidateSlots)} suất · {Number(detail.applicationsCount ?? 0)} đơn
                        </dd>
                    </div>
                    <div>
                        <dt className="text-xs text-tertiary">Khối lượng ước tính</dt>
                        <dd className="tabular mt-0.5 flex items-center gap-1.5 font-semibold text-primary">
                            <Clock className="size-4 text-fg-quaternary" aria-hidden="true" />
                            {Number(detail.estimatedHours)} giờ
                        </dd>
                    </div>
                    <div>
                        <dt className="text-xs text-tertiary">Hạn ứng tuyển</dt>
                        <dd className="tabular mt-0.5 font-semibold text-primary">
                            {applyDeadlineIso ? `${formatDate(applyDeadlineIso)} (${timeLeft(applyDeadlineIso)})` : "—"}
                        </dd>
                    </div>
                </dl>
            </header>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="flex flex-col gap-6 lg:col-span-8">
                    {contextHtml && (
                        <section aria-labelledby="sec-context" className="rounded-xl border border-secondary bg-primary p-6">
                            <h2 id="sec-context" className="text-lg font-semibold text-primary">
                                Bối cảnh
                            </h2>
                            <div
                                className="prose prose-sm mt-3 max-w-none text-secondary"
                                dangerouslySetInnerHTML={{ __html: contextHtml }}
                            />
                        </section>
                    )}

                    <section aria-labelledby="sec-problem" className="rounded-xl border border-secondary bg-primary p-6">
                        <h2 id="sec-problem" className="text-lg font-semibold text-primary">
                            Đề bài & Vấn đề cần giải quyết
                        </h2>
                        {problemHtml ? (
                            <div
                                className="prose prose-sm mt-3 max-w-none text-secondary"
                                dangerouslySetInnerHTML={{ __html: problemHtml }}
                            />
                        ) : (
                            <p className="mt-2 text-sm text-tertiary">Chưa có mô tả chi tiết vấn đề.</p>
                        )}

                        {requirementsHtml && (
                            <div className="mt-6 border-t border-secondary pt-5">
                                <h3 className="text-base font-semibold text-primary">Yêu cầu kỹ thuật & Phạm vi</h3>
                                <div
                                    className="prose prose-sm mt-2.5 max-w-none text-secondary"
                                    dangerouslySetInnerHTML={{ __html: requirementsHtml }}
                                />
                            </div>
                        )}

                        {deliverablesHtml && (
                            <div className="mt-6 border-t border-secondary pt-5">
                                <h3 className="text-base font-semibold text-primary">Sản phẩm cần nộp</h3>
                                <div
                                    className="prose prose-sm mt-2.5 max-w-none text-secondary"
                                    dangerouslySetInnerHTML={{ __html: deliverablesHtml }}
                                />
                            </div>
                        )}
                    </section>

                    {skills.length > 0 && (
                        <section aria-labelledby="sec-skills" className="rounded-xl border border-secondary bg-primary p-6">
                            <h2 id="sec-skills" className="text-lg font-semibold text-primary">
                                Kỹ năng liên quan
                            </h2>
                            <div className="mt-3 flex flex-col gap-4">
                                {requiredSkills.length > 0 && (
                                    <div>
                                        <h3 className="text-xs font-semibold uppercase tracking-wide text-tertiary">
                                            Kỹ năng bắt buộc
                                        </h3>
                                        <div className="mt-2 flex flex-wrap gap-2">
                                            {requiredSkills.map((sk) => (
                                                <Badge key={sk.id} size="md" type="color" color="brand">
                                                    {sk.name} · Mức {sk.level}/5
                                                </Badge>
                                            ))}
                                        </div>
                                    </div>
                                )}
                                {preferredSkills.length > 0 && (
                                    <div>
                                        <h3 className="text-xs font-semibold uppercase tracking-wide text-tertiary">
                                            Kỹ năng ưu tiên
                                        </h3>
                                        <div className="mt-2 flex flex-wrap gap-2">
                                            {preferredSkills.map((sk) => (
                                                <Badge key={sk.id} size="md" type="color" color="gray">
                                                    {sk.name} · Mức {sk.level}/5
                                                </Badge>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </section>
                    )}

                    <section aria-labelledby="sec-attachments" className="rounded-xl border border-secondary bg-primary p-6">
                        <h2 id="sec-attachments" className="mb-3 text-lg font-semibold text-primary">
                            Dữ liệu & Tài liệu đính kèm
                        </h2>
                        <AttachmentList attachments={attachments} />
                    </section>

                    <section aria-labelledby="sec-criteria" className="rounded-xl border border-secondary bg-primary p-6">
                        <h2 id="sec-criteria" className="mb-3 text-lg font-semibold text-primary">
                            Bảng tiêu chí chấm điểm & Trọng số
                        </h2>
                        <CriteriaTable criteria={criteria} locked={Boolean(detail.criteriaLockedAt)} />
                    </section>

                    <section aria-labelledby="sec-benefits-ip" className="rounded-xl border border-secondary bg-primary p-6">
                        <h2 id="sec-benefits-ip" className="text-lg font-semibold text-primary">
                            Quyền lợi & Điều khoản sở hữu bài làm
                        </h2>
                        <div className="mt-3 flex flex-col gap-5">
                            <div>
                                <h3 className="text-sm font-semibold text-primary">Quyền lợi</h3>
                                <p className="mt-1 text-sm font-medium text-brand-secondary">
                                    {formatBenefitRange(
                                        String(detail.benefitType ?? ""),
                                        detail.benefitMin != null ? Number(detail.benefitMin) : null,
                                        detail.benefitMax != null ? Number(detail.benefitMax) : null,
                                    )}
                                </p>
                                {benefitsHtml && (
                                    <div
                                        className="prose prose-sm mt-2 max-w-none text-secondary"
                                        dangerouslySetInnerHTML={{ __html: benefitsHtml }}
                                    />
                                )}
                            </div>

                            <div className="border-t border-secondary pt-4">
                                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-primary">
                                    <ShieldTick className="size-4 text-brand-secondary" aria-hidden="true" />
                                    Điều khoản sở hữu bài làm: {IP_LABEL[ipOwnership]}
                                </h3>
                                {ipTermsHtml ? (
                                    <div
                                        className="prose prose-sm mt-2 max-w-none text-secondary"
                                        dangerouslySetInnerHTML={{ __html: ipTermsHtml }}
                                    />
                                ) : (
                                    <p className="mt-1.5 text-sm text-secondary">
                                        Theo quy định mặc định của nền tảng, bài làm thuộc quyền sở hữu của sinh viên.
                                    </p>
                                )}
                            </div>
                        </div>
                    </section>

                    <section aria-labelledby="sec-qa" className="rounded-xl border border-secondary bg-primary p-6">
                        <h2 id="sec-qa" className="mb-4 text-lg font-semibold text-primary">
                            Hỏi đáp công khai ({questions.length})
                        </h2>
                        <QuestionBoard
                            challengeId={id}
                            questions={questions}
                            isAuthenticated={actor !== null}
                        />
                    </section>

                    {similarRows.length > 0 && (
                        <section aria-labelledby="sec-similar" className="flex flex-col gap-3">
                            <h2 id="sec-similar" className="text-lg font-semibold text-primary">
                                Bài toán tương tự
                            </h2>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                {similarRows.map((sim) => (
                                    <Link
                                        key={sim.id}
                                        href={`/challenges/${sim.id}`}
                                        className="flex flex-col justify-between gap-2 rounded-xl border border-secondary bg-primary p-4 transition hover:border-brand"
                                    >
                                        <div>
                                            <p className="text-xs text-tertiary">{sim.companyName}</p>
                                            <p className="mt-1 line-clamp-2 text-sm font-semibold text-primary">{sim.title}</p>
                                        </div>
                                        <div className="flex items-center justify-between text-xs text-tertiary">
                                            <span>{WORK_MODE_LABEL[sim.workMode]}</span>
                                            <span className="tabular">{timeLeft(sim.applyDeadline)}</span>
                                        </div>
                                    </Link>
                                ))}
                            </div>
                        </section>
                    )}
                </div>

                <aside className="flex flex-col gap-5 lg:col-span-4">
                    {isStudent && (
                        <FitPanel challengeId={id} match={matchData} aiStatus={aiStatus} />
                    )}

                    <ApplyPanel
                        challengeId={id}
                        challengeStatus={status}
                        applyDeadlinePassed={applyDeadlinePassed}
                        ipOwnership={ipOwnership}
                        ipTermsHtml={ipTermsHtml}
                        ipTermsVersion={Number(detail.ipTermsVersion ?? 1)}
                        gpaFilterEnabled={Boolean(detail.gpaFilterEnabled)}
                        minGpa={detail.minGpa != null ? Number(detail.minGpa) : null}
                        actorRole={actor?.role ?? null}
                        student={studentEligibility}
                    />

                    <section aria-labelledby="sec-timeline" className="rounded-xl border border-secondary bg-primary p-5">
                        <h2 id="sec-timeline" className="mb-4 text-base font-semibold text-primary">
                            Mốc thời gian
                        </h2>
                        <Timeline items={timelineItems} label="Mốc thời gian bài toán" />
                    </section>
                </aside>
            </div>
        </div>
    );
}
