import { requirePageActor } from "@/lib/session";
import { listInterviewsForStudent } from "@/modules/interview/service";
import {
    StudentInterviewsView,
    type StudentInterviewItem,
} from "@/components/student-flow/interviews-view";

export default async function StudentInterviewsPage() {
    const actor = await requirePageActor("STUDENT");
    const rows = await listInterviewsForStudent(actor, { upcomingOnly: false });

    const items: StudentInterviewItem[] = rows.map((row) => ({
        id: row.id,
        applicationId: row.applicationId,
        challengeId: row.challengeId,
        challengeTitle: row.challengeTitle,
        companyId: row.companyId,
        companyName: row.companyName,
        scheduledAt: row.scheduledAt.toISOString(),
        durationMinutes: row.durationMinutes,
        location: row.location,
        status: row.status,
        studentNote: row.studentNote,
    }));

    return <StudentInterviewsView items={items} serverNowIso={new Date().toISOString()} />;
}
