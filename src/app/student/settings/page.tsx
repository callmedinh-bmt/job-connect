import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { getAccountSettings } from "@/modules/identity/service";
import { StudentSettingsView, type StudentSettingsData } from "@/components/student/settings-view";

export default async function StudentSettingsPage() {
    const actor = await requirePageActor("STUDENT");
    const [settings, consents] = await Promise.all([
        getAccountSettings(actor),
        db
            .select({
                id: schema.consents.id,
                type: schema.consents.type,
                granted: schema.consents.granted,
                termsVersion: schema.consents.termsVersion,
                grantedAt: schema.consents.grantedAt,
            })
            .from(schema.consents)
            .where(eq(schema.consents.userId, actor.id))
            .orderBy(desc(schema.consents.grantedAt))
            .limit(50),
    ]);

    const serialized: StudentSettingsData = {
        user: {
            id: settings.user.id,
            name: settings.user.name,
            email: settings.user.email,
            emailVerified: settings.user.emailVerified,
            createdAt: settings.user.createdAt.toISOString(),
            lastLoginAt: settings.user.lastLoginAt ? settings.user.lastLoginAt.toISOString() : null,
        },
        privacy: {
            shareResultsEnabled: settings.privacy?.shareResultsEnabled ?? false,
            aiScoreVisible: settings.privacy?.aiScoreVisible ?? true,
        },
        notificationPreferences: settings.notificationPreferences,
        consents: consents.map((c) => ({
            ...c,
            grantedAt: c.grantedAt.toISOString(),
        })),
    };

    return <StudentSettingsView data={serialized} />;
}
