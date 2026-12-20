import { requirePageActor } from "@/lib/session";
import { FEEDBACK_STATUS } from "@/modules/common/enums";
import { getAiScoreDistribution, getSettings, listAlgorithmVersions, listFaculties, listMajors, listMatchFeedback } from "@/modules/school/queries";
import type { MatchExplanation } from "@/modules/matching/schema";
import type { MatchWeightsInput } from "@/modules/school/dto";
import { AiMonitoringView, type AiFeedbackRow, type AiVersionRow } from "@/components/school/ai/ai-monitoring-view";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PageProps {
    searchParams: Promise<{ facultyId?: string; majorId?: string; feedbackStatus?: string; cursor?: string }>;
}

export default async function SchoolAiPage({ searchParams }: PageProps) {
    const [actor, sp] = await Promise.all([requirePageActor("SCHOOL"), searchParams]);
    const facultyId = sp.facultyId && UUID_RE.test(sp.facultyId) ? sp.facultyId : undefined;
    const majorId = sp.majorId && UUID_RE.test(sp.majorId) ? sp.majorId : undefined;
    const feedbackStatus = FEEDBACK_STATUS.find((s) => s === sp.feedbackStatus);

    const [distribution, feedbackPage, versions, settings, faculties, majors] = await Promise.all([
        getAiScoreDistribution(actor, { facultyId, majorId }),
        listMatchFeedback(actor, { status: feedbackStatus, cursor: sp.cursor || undefined, limit: 10 }),
        listAlgorithmVersions(actor),
        getSettings(actor),
        listFaculties(actor),
        listMajors(actor),
    ]);

    const feedback: AiFeedbackRow[] = feedbackPage.items.map((raw) => {
        const r = raw as {
            id: string; userName: string; userRole: "STUDENT" | "COMPANY" | "SCHOOL"; challengeTitle: string; challengeId: string;
            studentCode: string | null; message: string; status: "OPEN" | "REVIEWED"; createdAt: Date;
            score: { kind: "LIVE" | "SNAPSHOT"; fitScore: number; potentialScore: number | null; explanation: MatchExplanation; algorithmVersion: number } | null;
        };
        return {
            id: r.id,
            userName: r.userName,
            userRole: r.userRole,
            challengeTitle: r.challengeTitle,
            challengeId: r.challengeId,
            studentCode: r.studentCode,
            message: r.message,
            status: r.status,
            createdAt: r.createdAt.toISOString(),
            score: r.score && {
                isSnapshot: r.score.kind === "SNAPSHOT",
                fitScore: r.score.fitScore,
                potentialScore: r.score.potentialScore,
                algorithmVersion: r.score.algorithmVersion,
                components: r.score.explanation.components,
                matchedSkills: r.score.explanation.matchedSkills,
                missingSkills: r.score.explanation.missingSkills,
                missingData: r.score.explanation.missingData,
            },
        };
    });

    const versionRows: AiVersionRow[] = versions.map((v) => ({
        id: v.id,
        version: v.version,
        weights: v.weights as MatchWeightsInput,
        reason: v.reason,
        createdByName: v.createdByName,
        createdAt: v.createdAt.toISOString(),
    }));

    return (
        <AiMonitoringView
            enabled={settings["match.enabled"] === true}
            currentVersion={Number(settings["match.algorithmVersion"])}
            currentWeights={settings["match.weights"] as MatchWeightsInput}
            distribution={distribution}
            feedback={feedback}
            feedbackNextCursor={feedbackPage.nextCursor}
            versions={versionRows}
            faculties={faculties.map((f) => ({ id: f.id, name: f.name }))}
            majors={majors.map((m) => ({ id: m.id, name: m.name }))}
        />
    );
}
