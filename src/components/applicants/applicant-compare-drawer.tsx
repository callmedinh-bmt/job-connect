"use client";

import Link from "next/link";
import { CheckCircle, File06, LinkExternal01, XClose, XCircle } from "@untitledui/icons";
import { SlideoutMenu } from "@/components/application/slideout-menus/slideout-menu";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import { PROJECT_KIND_LABEL } from "@/modules/common/labels";
import { fitScoreLabel, type ApplicantItem, type ChallengeSkillSummary } from "./types";

export interface ApplicantCompareDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    challengeId: string;
    applicants: ApplicantItem[];
    challengeSkills: ChallengeSkillSummary[];
    gpaFilterEnabled: boolean;
    aiEnabled: boolean;
    onRemove: (applicationId: string) => void;
    onOpenCv: (applicant: ApplicantItem) => void;
    onOpenExplain: (applicant: ApplicantItem) => void;
}

export function ApplicantCompareDrawer({
    isOpen,
    onClose,
    challengeId,
    applicants,
    challengeSkills,
    gpaFilterEnabled,
    aiEnabled,
    onRemove,
    onOpenCv,
    onOpenExplain,
}: ApplicantCompareDrawerProps) {
    return (
        <SlideoutMenu
            isOpen={isOpen && applicants.length > 0}
            onOpenChange={(open) => !open && onClose()}
            isDismissable
            className="max-w-5xl"
        >
            <SlideoutMenu.Header onClose={onClose} className="border-b border-secondary pb-4">
                <div className="flex flex-col gap-1 pr-8">
                    <h2 className="text-lg font-semibold text-primary">
                        So sánh ứng viên ({applicants.length}/4)
                    </h2>
                    <p className="text-sm text-tertiary">
                        Đối chiếu kỹ năng, dự án và điểm đánh giá cạnh nhau. Điểm AI chỉ mang tính gợi ý.
                    </p>
                </div>
            </SlideoutMenu.Header>

            <SlideoutMenu.Content className="py-5">
                <div className="overflow-x-auto rounded-xl border border-secondary">
                    <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                        <thead>
                            <tr className="border-b border-secondary bg-secondary/50">
                                <th scope="col" className="w-44 p-3.5 text-xs font-semibold text-tertiary">
                                    Tiêu chí
                                </th>
                                {applicants.map((app) => (
                                    <th key={app.id} scope="col" className="min-w-48 border-l border-secondary p-3.5 align-top">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex min-w-0 flex-col gap-0.5">
                                                <Link
                                                    href={`/company/challenges/${challengeId}/applicants/${app.id}`}
                                                    className="truncate font-semibold text-brand-secondary hover:underline"
                                                >
                                                    {app.student.fullName}
                                                </Link>
                                                <span className="tabular text-xs font-normal text-tertiary">
                                                    {app.student.studentCode ?? "—"}
                                                </span>
                                            </div>
                                            {applicants.length > 2 && (
                                                <button
                                                    type="button"
                                                    onClick={() => onRemove(app.id)}
                                                    aria-label={`Bỏ ${app.student.fullName} khỏi so sánh`}
                                                    className="rounded-md p-1 text-fg-quaternary transition hover:bg-secondary hover:text-primary"
                                                >
                                                    <XClose className="size-4" aria-hidden="true" />
                                                </button>
                                            )}
                                        </div>
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-secondary">
                            <tr>
                                <th scope="row" className="bg-secondary/20 p-3.5 font-medium text-secondary">Trạng thái</th>
                                {applicants.map((app) => (
                                    <td key={app.id} className="border-l border-secondary p-3.5">
                                        <StatusBadge kind="application" status={app.status} size="sm" />
                                    </td>
                                ))}
                            </tr>

                            <tr>
                                <th scope="row" className="bg-secondary/20 p-3.5 font-medium text-secondary">Ngành &amp; Năm học</th>
                                {applicants.map((app) => (
                                    <td key={app.id} className="border-l border-secondary p-3.5 text-secondary">
                                        <div>{app.student.majorName ?? "—"}</div>
                                        <div className="tabular text-xs text-tertiary">
                                            {app.student.yearOfStudy ? `Năm ${app.student.yearOfStudy}` : "Chưa rõ năm học"}
                                        </div>
                                    </td>
                                ))}
                            </tr>

                            {gpaFilterEnabled && (
                                <tr>
                                    <th scope="row" className="bg-secondary/20 p-3.5 font-medium text-secondary">GPA</th>
                                    {applicants.map((app) => (
                                        <td key={app.id} className="tabular border-l border-secondary p-3.5 font-medium text-primary">
                                            {app.student.gpa !== null ? formatNumber(app.student.gpa, 2) : "—"}
                                        </td>
                                    ))}
                                </tr>
                            )}

                            <tr>
                                <th scope="row" className="bg-secondary/20 p-3.5 font-medium text-secondary">
                                    <div>% phù hợp</div>
                                    <div className="text-xs font-normal text-tertiary">AI gợi ý</div>
                                </th>
                                {applicants.map((app) => (
                                    <td key={app.id} className="border-l border-secondary p-3.5">
                                        {!aiEnabled ? (
                                            <span className="text-xs text-tertiary">AI đang tắt</span>
                                        ) : !app.student.aiScoreVisible ? (
                                            <Badge color="gray" size="sm">Không dùng điểm AI</Badge>
                                        ) : app.fitScore === null ? (
                                            <span className="text-xs text-tertiary">Đang tính…</span>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => onOpenExplain(app)}
                                                className="inline-flex flex-col items-start text-left hover:underline"
                                            >
                                                <span className="tabular font-semibold text-brand-secondary">
                                                    {formatNumber(app.fitScore)}%
                                                </span>
                                                <span className="text-xs text-tertiary">{fitScoreLabel(app.fitScore)}</span>
                                            </button>
                                        )}
                                    </td>
                                ))}
                            </tr>

                            <tr>
                                <th scope="row" className="bg-secondary/20 p-3.5 font-medium text-secondary">
                                    <div>Điểm tiềm năng</div>
                                    <div className="text-xs font-normal text-tertiary">AI gợi ý</div>
                                </th>
                                {applicants.map((app) => (
                                    <td key={app.id} className="border-l border-secondary p-3.5">
                                        {!aiEnabled ? (
                                            <span className="text-xs text-tertiary">AI đang tắt</span>
                                        ) : !app.student.aiScoreVisible ? (
                                            <Badge color="gray" size="sm">Không dùng điểm AI</Badge>
                                        ) : app.potentialScore === null ? (
                                            <span className="text-xs text-tertiary">Đang tính…</span>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => onOpenExplain(app)}
                                                className="tabular font-semibold text-brand-secondary hover:underline"
                                            >
                                                {formatNumber(app.potentialScore)}/100
                                            </button>
                                        )}
                                    </td>
                                ))}
                            </tr>

                            <tr>
                                <th scope="row" className="bg-secondary/20 p-3.5 font-medium text-secondary">
                                    <div>Điểm bài làm</div>
                                    <div className="text-xs font-normal text-tertiary">Người chấm</div>
                                </th>
                                {applicants.map((app) => (
                                    <td key={app.id} className="tabular border-l border-secondary p-3.5 font-semibold text-primary">
                                        {app.workScore !== null ? `${formatNumber(app.workScore, 1)}/10` : "Chưa chấm"}
                                    </td>
                                ))}
                            </tr>

                            {challengeSkills.length > 0 && (
                                <tr>
                                    <th scope="row" className="bg-secondary/20 p-3.5 align-top font-medium text-secondary">
                                        Kỹ năng yêu cầu
                                    </th>
                                    {applicants.map((app) => {
                                        const owned = new Map(app.snapshot.skills.map((s) => [s.skillId, s]));
                                        return (
                                            <td key={app.id} className="border-l border-secondary p-3.5 align-top">
                                                <ul className="flex flex-col gap-1.5">
                                                    {challengeSkills.map((cs) => {
                                                        const match = owned.get(cs.skillId);
                                                        return (
                                                            <li key={cs.skillId} className="flex items-center gap-1.5 text-xs">
                                                                {match ? (
                                                                    <CheckCircle className="size-3.5 shrink-0 text-fg-success-secondary" aria-hidden="true" />
                                                                ) : (
                                                                    <XCircle className="size-3.5 shrink-0 text-fg-error-secondary" aria-hidden="true" />
                                                                )}
                                                                <span className={match ? "text-primary" : "text-tertiary"}>
                                                                    {cs.name}
                                                                    {match ? ` (${match.level}/5)` : ""}
                                                                    {cs.kind === "REQUIRED" ? " *" : ""}
                                                                </span>
                                                            </li>
                                                        );
                                                    })}
                                                </ul>
                                            </td>
                                        );
                                    })}
                                </tr>
                            )}

                            <tr>
                                <th scope="row" className="bg-secondary/20 p-3.5 align-top font-medium text-secondary">
                                    Dự án &amp; Bằng chứng
                                </th>
                                {applicants.map((app) => (
                                    <td key={app.id} className="border-l border-secondary p-3.5 align-top">
                                        {app.snapshot.projects.length === 0 ? (
                                            <span className="text-xs text-tertiary">Chưa có dự án trong hồ sơ</span>
                                        ) : (
                                            <ul className="flex flex-col gap-2">
                                                {app.snapshot.projects.slice(0, 4).map((p) => (
                                                    <li key={p.id} className="flex flex-col gap-0.5 text-xs">
                                                        <div className="flex items-center gap-1.5">
                                                            <Badge color="gray" size="sm">
                                                                {PROJECT_KIND_LABEL[p.kind] ?? p.kind}
                                                            </Badge>
                                                            {p.url ? (
                                                                <a
                                                                    href={p.url}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="inline-flex items-center gap-0.5 font-medium text-brand-secondary hover:underline"
                                                                >
                                                                    {p.title}
                                                                    <LinkExternal01 className="size-3" aria-hidden="true" />
                                                                </a>
                                                            ) : (
                                                                <span className="font-medium text-primary">{p.title}</span>
                                                            )}
                                                        </div>
                                                        {p.description && (
                                                            <p className="line-clamp-2 text-tertiary">{p.description}</p>
                                                        )}
                                                    </li>
                                                ))}
                                                {app.snapshot.projects.length > 4 && (
                                                    <li className="text-xs text-tertiary">
                                                        +{app.snapshot.projects.length - 4} mục khác
                                                    </li>
                                                )}
                                            </ul>
                                        )}
                                    </td>
                                ))}
                            </tr>

                            <tr>
                                <th scope="row" className="bg-secondary/20 p-3.5 align-top font-medium text-secondary">
                                    Thư động lực
                                </th>
                                {applicants.map((app) => (
                                    <td key={app.id} className="border-l border-secondary p-3.5 align-top text-xs text-secondary">
                                        {app.motivation ? (
                                            <p className="line-clamp-4 whitespace-pre-wrap">{app.motivation}</p>
                                        ) : (
                                            <span className="text-tertiary">Không có</span>
                                        )}
                                    </td>
                                ))}
                            </tr>

                            <tr>
                                <th scope="row" className="bg-secondary/20 p-3.5 font-medium text-secondary">Ngày nộp &amp; CV</th>
                                {applicants.map((app) => (
                                    <td key={app.id} className="border-l border-secondary p-3.5">
                                        <div className="flex flex-col items-start gap-2">
                                            <span className="tabular text-xs text-tertiary">
                                                {formatDateTime(app.appliedAt)}
                                            </span>
                                            {app.cvId ? (
                                                <Button
                                                    type="button"
                                                    color="secondary"
                                                    size="sm"
                                                    iconLeading={File06}
                                                    onClick={() => onOpenCv(app)}
                                                >
                                                    Xem CV
                                                </Button>
                                            ) : (
                                                <span className="text-xs text-tertiary">Không kèm CV</span>
                                            )}
                                        </div>
                                    </td>
                                ))}
                            </tr>
                        </tbody>
                    </table>
                </div>
            </SlideoutMenu.Content>
        </SlideoutMenu>
    );
}
