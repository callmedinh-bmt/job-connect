"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle, CheckVerified02, Code02, Eye, File06, GraduationHat01, LayersThree01 } from "@untitledui/icons";
import { Tabs } from "@/components/application/tabs/tabs";
import { BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { PageHeader } from "@/components/shared/page-header";
import { formatNumber } from "@/lib/datetime";
import { ProfileBasicForm } from "./profile-basic-form";
import { ProfileCvsPanel } from "./profile-cvs-panel";
import { ProfilePreviewDrawer } from "./profile-preview-drawer";
import { ProfileProjectsPanel } from "./profile-projects-panel";
import { ProfileSkillsPanel } from "./profile-skills-panel";
import type { ProfileCatalogData, StudentProfileData } from "./profile-types";

export type ProfileTabKey = "academic" | "skills" | "projects" | "cvs";

function tabForMissingItem(item: string): ProfileTabKey {
    const lower = item.toLowerCase();
    if (lower.includes("kỹ năng")) return "skills";
    if (lower.includes("dự án") || lower.includes("chứng chỉ")) return "projects";
    if (lower.includes("cv")) return "cvs";
    return "academic";
}

export function StudentProfileView({
    profile,
    catalog,
    initialTab = "academic",
}: {
    profile: StudentProfileData;
    catalog: ProfileCatalogData;
    initialTab?: ProfileTabKey;
}) {
    const [activeTab, setActiveTab] = useState<ProfileTabKey>(initialTab);
    const [previewOpen, setPreviewOpen] = useState(false);

    const { score, missing } = profile.completenessBreakdown;

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Hồ sơ sinh viên"
                description="Cập nhật học tập, kỹ năng, dự án và CV để doanh nghiệp đánh giá chính xác năng lực của bạn."
                badge={
                    profile.verifiedAt ? (
                        <BadgeWithIcon color="success" size="md" iconLeading={CheckVerified02}>
                            Đã xác minh sinh viên
                        </BadgeWithIcon>
                    ) : (
                        <BadgeWithIcon color="warning" size="md" iconLeading={AlertCircle}>
                            Chờ nhà trường xác minh
                        </BadgeWithIcon>
                    )
                }
                actions={
                    <Button color="secondary" size="md" iconLeading={Eye} onClick={() => setPreviewOpen(true)}>
                        Xem trước như doanh nghiệp thấy
                    </Button>
                }
            />

            {/* Thanh hoàn thiện hồ sơ */}
            <section aria-labelledby="completeness-heading" className="flex flex-col gap-3 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <h2 id="completeness-heading" className="text-sm font-semibold text-primary">
                            Mức độ hoàn thiện hồ sơ
                        </h2>
                        {score >= 100 && (
                            <BadgeWithIcon color="success" size="sm" iconLeading={CheckCircle}>
                                Hoàn chỉnh
                            </BadgeWithIcon>
                        )}
                    </div>
                    <span className="tabular text-md font-semibold text-primary">{formatNumber(score)}%</span>
                </div>

                <div
                    role="progressbar"
                    aria-valuenow={score}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Phần trăm hoàn thiện hồ sơ"
                    className="h-2 w-full overflow-hidden rounded-full bg-tertiary"
                >
                    <div
                        className="h-full rounded-full bg-brand-solid transition-all duration-200"
                        style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
                    />
                </div>

                {missing.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-xs font-medium text-tertiary">Cần bổ sung:</span>
                        {missing.map((item) => (
                            <button
                                key={item}
                                type="button"
                                onClick={() => setActiveTab(tabForMissingItem(item))}
                                className="rounded-lg bg-secondary px-2.5 py-1 text-xs font-medium text-secondary ring-1 ring-secondary transition hover:bg-primary_hover hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                            >
                                {item}
                            </button>
                        ))}
                    </div>
                )}
            </section>

            <Tabs
                selectedKey={activeTab}
                onSelectionChange={(key) => setActiveTab(key as ProfileTabKey)}
                className="gap-6"
            >
                <Tabs.List type="underline" size="md" className="overflow-x-auto">
                    <Tabs.Item id="academic" icon={GraduationHat01}>
                        Thông tin & Học tập
                    </Tabs.Item>
                    <Tabs.Item id="skills" icon={LayersThree01} badge={profile.skills.length || undefined}>
                        Kỹ năng
                    </Tabs.Item>
                    <Tabs.Item id="projects" icon={Code02} badge={profile.projects.length || undefined}>
                        Dự án & Chứng chỉ
                    </Tabs.Item>
                    <Tabs.Item id="cvs" icon={File06} badge={profile.cvs.length || undefined}>
                        Quản lý CV
                    </Tabs.Item>
                </Tabs.List>

                <Tabs.Panel id="academic">
                    <ProfileBasicForm profile={profile} catalog={catalog} />
                </Tabs.Panel>
                <Tabs.Panel id="skills">
                    <ProfileSkillsPanel skills={profile.skills} catalogSkills={catalog.skills} />
                </Tabs.Panel>
                <Tabs.Panel id="projects">
                    <ProfileProjectsPanel projects={profile.projects} catalogSkills={catalog.skills} />
                </Tabs.Panel>
                <Tabs.Panel id="cvs">
                    <ProfileCvsPanel cvs={profile.cvs} />
                </Tabs.Panel>
            </Tabs>

            <ProfilePreviewDrawer isOpen={previewOpen} onOpenChange={setPreviewOpen} />
        </div>
    );
}
