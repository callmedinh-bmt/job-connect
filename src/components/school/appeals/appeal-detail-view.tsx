"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Bell01, Clock } from "@untitledui/icons";
import { BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { NativeSelect } from "@/components/base/select/select-native";
import { TextArea } from "@/components/base/textarea/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter } from "@/components/shared/form-section";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Timeline, type TimelineItem } from "@/components/shared/timeline";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError, useApiMutation } from "@/components/shared/use-api";
import { formatNumber } from "@/lib/datetime";

export interface AppealDetail {
    id: string;
    challengeId: string;
    challengeTitle: string;
    companyName: string;
    studentName: string;
    studentCode: string | null;
    studentEmail: string;
    status: string;
    reason: string;
    companyReply: string | null;
    resolution: string | null;
    resolvedAt: string | null;
    createdAt: string;
    updatedAt: string;
    result: {
        total: number;
        rank: number | null;
        feedback: string;
        gradersCount: number;
        breakdown: { name: string; weight: number; avg: number }[];
    } | null;
    scores: { criterionId: string; criterionName: string; graderName: string; score: number; comment: string | null }[];
}

const MAX_RESOLUTION = 2000;

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="flex flex-col gap-3 border-b border-secondary py-6 first:pt-0 last:border-b-0">
            <h2 className="text-md font-semibold text-primary">{title}</h2>
            {children}
        </section>
    );
}

function ReplyReminder({ appealId }: { appealId: string }) {
    const toast = useToast();
    const [loading, setLoading] = useState(false);

    const remind = async () => {
        setLoading(true);
        try {
            await apiFetch(`/api/v1/school/appeals/${appealId}/request-reply`, { method: "POST" });
            toast.success("Đã gửi nhắc tới doanh nghiệp.");
        } catch (e) {
            toast.error(describeError(e));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="flex flex-col items-start gap-3">
            <BadgeWithIcon color="warning" size="sm" iconLeading={Clock}>
                Doanh nghiệp chưa trả lời
            </BadgeWithIcon>
            <p className="max-w-xl text-sm text-tertiary">Bạn có thể quyết định ngay, hoặc nhắc doanh nghiệp trả lời trước để có thêm căn cứ. Mỗi người nhận chỉ được nhắc một lần mỗi ngày.</p>
            <Button color="secondary" size="sm" iconLeading={Bell01} isLoading={loading} onClick={remind}>
                Yêu cầu doanh nghiệp trả lời
            </Button>
        </div>
    );
}

function DecisionForm({ appealId }: { appealId: string }) {
    const router = useRouter();
    const toast = useToast();
    const [decision, setDecision] = useState<"UPHELD" | "ADJUSTED">("UPHELD");
    const [resolution, setResolution] = useState("");
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [touched, setTouched] = useState(false);
    const mutation = useApiMutation<{ decision: string; resolution: string }>(`/api/v1/school/appeals/${appealId}/resolve`);

    const fieldError =
        mutation.fieldErrors.resolution ??
        (touched && !resolution.trim() ? "Bắt buộc nhập nội dung quyết định" : resolution.length > MAX_RESOLUTION ? "Nội dung quá dài" : null);

    const onSubmit = () => {
        setTouched(true);
        if (!resolution.trim() || resolution.length > MAX_RESOLUTION) return;
        setConfirmOpen(true);
    };

    const confirm = async () => {
        await mutation.run({ decision, resolution: resolution.trim() });
        toast.success("Đã gửi quyết định phúc tra cho sinh viên.");
        router.refresh();
    };

    return (
        <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e) => {
                e.preventDefault();
                onSubmit();
            }}
        >
            <NativeSelect
                label="Quyết định"
                value={decision}
                onChange={(e) => setDecision(e.target.value as "UPHELD" | "ADJUSTED")}
                options={[
                    { label: "Giữ nguyên kết quả", value: "UPHELD" },
                    { label: "Điều chỉnh kết quả", value: "ADJUSTED" },
                ]}
            />
            <div className="flex flex-col gap-1.5">
                <TextArea
                    label="Nội dung quyết định"
                    isRequired
                    rows={5}
                    value={resolution}
                    onChange={setResolution}
                    isInvalid={Boolean(fieldError)}
                    placeholder="Ví dụ: Đã đối chiếu bài nộp với tiêu chí 2, điểm của doanh nghiệp phù hợp nên giữ nguyên."
                    hint="Sinh viên nhận nguyên văn nội dung này trong thông báo."
                />
                <div className="flex items-start justify-between gap-3">
                    <FieldError message={fieldError} />
                    <CharCounter value={resolution} max={MAX_RESOLUTION} className="ml-auto" />
                </div>
            </div>
            <Button type="submit" size="md" isLoading={mutation.isLoading}>
                Gửi quyết định
            </Button>
            <ConfirmDialog
                isOpen={confirmOpen}
                onOpenChange={setConfirmOpen}
                title="Gửi quyết định phúc tra?"
                description="Quyết định được gửi ngay cho sinh viên và không thể sửa sau khi gửi."
                confirmLabel="Gửi quyết định"
                onConfirm={confirm}
            />
        </form>
    );
}

export function AppealDetailView({ appeal }: { appeal: AppealDetail }) {
    const isPending = appeal.status === "OPEN" || appeal.status === "COMPANY_REPLIED";

    const timeline: TimelineItem[] = [
        ...(appeal.resolvedAt ? [{ id: "resolved", title: appeal.status === "RESOLVED_ADJUSTED" ? "Nhà trường điều chỉnh kết quả" : "Nhà trường giữ nguyên kết quả", at: appeal.resolvedAt, reason: appeal.resolution }] : []),
        ...(appeal.status === "COMPANY_REPLIED" ? [{ id: "replied", title: "Doanh nghiệp trả lời", at: appeal.updatedAt, actor: appeal.companyName }] : []),
        { id: "created", title: "Sinh viên gửi yêu cầu", at: appeal.createdAt, actor: appeal.studentName },
    ];

    return (
        <div className="flex flex-col gap-6">
            <div>
                <Button href="/school/appeals" color="link-gray" size="sm" iconLeading={ArrowLeft}>
                    Danh sách phúc tra
                </Button>
            </div>
            <PageHeader
                title={`Phúc tra của ${appeal.studentName}`}
                badge={<StatusBadge kind="appeal" status={appeal.status} />}
                description={
                    <>
                        {appeal.challengeTitle} · {appeal.companyName} · <span className="tabular">{appeal.studentCode ?? appeal.studentEmail}</span>
                    </>
                }
            />

            <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
                <div className="flex min-w-0 flex-col">
                    <Section title="Lý do của sinh viên">
                        <p className="max-w-3xl text-sm whitespace-pre-line text-secondary">{appeal.reason}</p>
                    </Section>

                    <Section title="Phản hồi của doanh nghiệp">
                        {appeal.companyReply ? (
                            <p className="max-w-3xl text-sm whitespace-pre-line text-secondary">{appeal.companyReply}</p>
                        ) : appeal.status === "OPEN" ? (
                            <ReplyReminder appealId={appeal.id} />
                        ) : (
                            <p className="text-sm text-tertiary">Doanh nghiệp không có phản hồi trước khi nhà trường quyết định.</p>
                        )}
                    </Section>

                    <Section title="Điểm chấm">
                        {appeal.result ? (
                            <div className="flex flex-col gap-5">
                                <p className="text-sm text-tertiary">
                                    Tổng điểm <span className="tabular text-lg font-semibold text-primary">{formatNumber(appeal.result.total, 2)}</span>
                                    <span className="tabular"> / 10</span>
                                    {appeal.result.rank !== null && <span className="tabular"> · Hạng {formatNumber(appeal.result.rank)}</span>}
                                    <span className="tabular"> · {formatNumber(appeal.result.gradersCount)} người chấm</span>
                                </p>
                                {appeal.result.breakdown.length > 0 && (
                                    <table className="w-full max-w-2xl text-left text-sm">
                                        <caption className="sr-only">Điểm trung bình theo tiêu chí</caption>
                                        <thead>
                                            <tr className="border-b border-secondary text-tertiary">
                                                <th scope="col" className="py-2 pr-4 font-medium">Tiêu chí</th>
                                                <th scope="col" className="py-2 pr-4 text-right font-medium">Trọng số</th>
                                                <th scope="col" className="py-2 text-right font-medium">Điểm trung bình</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-secondary">
                                            {appeal.result.breakdown.map((b) => (
                                                <tr key={b.name}>
                                                    <th scope="row" className="py-2 pr-4 font-medium text-primary">{b.name}</th>
                                                    <td className="tabular py-2 pr-4 text-right text-secondary">{formatNumber(b.weight)}%</td>
                                                    <td className="tabular py-2 text-right text-primary">{formatNumber(b.avg, 2)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                                {appeal.result.feedback && (
                                    <div className="flex max-w-3xl flex-col gap-1">
                                        <h3 className="text-sm font-semibold text-primary">Nhận xét chung</h3>
                                        <p className="text-sm whitespace-pre-line text-secondary">{appeal.result.feedback}</p>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <p className="text-sm text-tertiary">Bài nộp này chưa có kết quả tổng hợp.</p>
                        )}
                        {appeal.scores.length > 0 && (
                            <div className="flex flex-col gap-2 pt-2">
                                <h3 className="text-sm font-semibold text-primary">Điểm từng người chấm</h3>
                                <ul className="divide-y divide-secondary rounded-lg ring-1 ring-secondary">
                                    {appeal.scores.map((s) => (
                                        <li key={`${s.criterionId}-${s.graderName}`} className="flex flex-col gap-1 p-3">
                                            <p className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                                                <span className="font-medium text-primary">{s.criterionName}</span>
                                                <span className="tabular font-semibold text-primary">{formatNumber(s.score, 1)}</span>
                                            </p>
                                            <p className="text-xs text-tertiary">{s.graderName}</p>
                                            {s.comment && <p className="text-sm text-secondary">{s.comment}</p>}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </Section>
                </div>

                <aside className="flex min-w-0 flex-col gap-8">
                    <section className="flex flex-col gap-4" aria-labelledby="decision-heading">
                        <h2 id="decision-heading" className="text-md font-semibold text-primary">
                            {isPending ? "Quyết định của nhà trường" : "Quyết định đã gửi"}
                        </h2>
                        {isPending ? (
                            <DecisionForm appealId={appeal.id} />
                        ) : (
                            <p className="text-sm whitespace-pre-line text-secondary">{appeal.resolution ?? "Không có nội dung."}</p>
                        )}
                    </section>
                    <section className="flex flex-col gap-4" aria-labelledby="timeline-heading">
                        <h2 id="timeline-heading" className="text-md font-semibold text-primary">Tiến trình</h2>
                        <Timeline items={timeline} label="Tiến trình phúc tra" />
                    </section>
                </aside>
            </div>
        </div>
    );
}
