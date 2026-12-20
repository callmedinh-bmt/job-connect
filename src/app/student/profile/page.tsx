import { asc } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { getMyProfile } from "@/modules/student/service";
import { StudentProfileView, type ProfileTabKey } from "@/components/student/profile-view";
import type { ProfileCatalogData, StudentProfileData } from "@/components/student/profile-types";

const VALID_TABS: ProfileTabKey[] = ["academic", "skills", "projects", "cvs"];

export default async function StudentProfilePage({
    searchParams,
}: {
    searchParams: Promise<{ tab?: string }>;
}) {
    const [actor, sp] = await Promise.all([requirePageActor("STUDENT"), searchParams]);

    const [profile, schools, faculties, majors, skills] = await Promise.all([
        getMyProfile(actor),
        db
            .select({ id: schema.schools.id, name: schema.schools.name, code: schema.schools.code })
            .from(schema.schools)
            .orderBy(asc(schema.schools.name)),
        db
            .select({
                id: schema.faculties.id,
                schoolId: schema.faculties.schoolId,
                name: schema.faculties.name,
                code: schema.faculties.code,
            })
            .from(schema.faculties)
            .orderBy(asc(schema.faculties.name)),
        db
            .select({
                id: schema.majors.id,
                facultyId: schema.majors.facultyId,
                name: schema.majors.name,
                code: schema.majors.code,
            })
            .from(schema.majors)
            .orderBy(asc(schema.majors.name)),
        db
            .select({
                id: schema.skills.id,
                name: schema.skills.name,
                slug: schema.skills.slug,
                category: schema.skills.category,
            })
            .from(schema.skills)
            .orderBy(asc(schema.skills.category), asc(schema.skills.name)),
    ]);

    const serializedProfile: StudentProfileData = {
        ...profile,
        verifiedAt: profile.verifiedAt ? profile.verifiedAt.toISOString() : null,
        updatedAt: profile.updatedAt.toISOString(),
        cvs: profile.cvs.map((cv) => ({
            ...cv,
            createdAt: cv.createdAt.toISOString(),
        })),
    };

    const catalog: ProfileCatalogData = { schools, faculties, majors, skills };
    const initialTab: ProfileTabKey = VALID_TABS.includes(sp.tab as ProfileTabKey)
        ? (sp.tab as ProfileTabKey)
        : "academic";

    return <StudentProfileView profile={serializedProfile} catalog={catalog} initialTab={initialTab} />;
}
