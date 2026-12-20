"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowUpRight, CheckCircle, Lock01, ShieldTick } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { FieldError } from "@/components/shared/field-error";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { describeError, useApiMutation } from "@/components/shared/use-api";
import { formatDateTime } from "@/lib/datetime";
import type { ChallengeStatus, IpOwnership, UserRole } from "@/modules/common/enums";
import { IP_LABEL } from "@/modules/common/labels";
import type { StudentApplyEligibility } from "./types";

export interface ApplyPanelProps {
    challengeId: string;
    challengeStatus: ChallengeStatus;
    applyDeadlinePassed: boolean;
    ipOwnership: IpOwnership;
    ipTermsHtml: string;
    ipTermsVersion: number;
    gpaFilterEnabled: boolean;
    minGpa: number | null;
    actorRole: UserRole | null;
    student: StudentApplyEligibility | null;
}

export function ApplyPanel({
    challengeId,
    challengeStatus,
    applyDeadlinePassed,
    ipOwnership,
    ipTermsHtml,
    ipTermsVersion,
    gpaFilterEnabled,
    minGpa,
    actorRole,
    student,
}: ApplyPanelProps) {
    const router = useRouter();
    const toast = useToast();

    const defaultCv = student?.cvs.find((c) => c.isDefault)?.id ?? student?.cvs[0]?.id ?? "";
    const [cvId, setCvId] = useState<string>(defaultCv);
    const [motivation, setMotivation] = useState("");
    const [ipTermsAccepted, setIpTermsAccepted] = useState(false);
    const [dataProcessingAccepted, setDataProcessingAccepted] = useState(false);
    /** Mặc định KHÔNG chọn (quy tắc 16). */
    const [retainProfile, setRetainProfile] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);

    const applyMutation = useApiMutation<
        {
            challengeId: string;
            motivation: string;
            cvId: string | null;
            consents: {
                dataProcessing: true;
                ipTerms: true;
                retainProfile: boolean;
                termsVersion: string;
            };
        },
        { applicationId: string }
    >("/api/v1/applications", "POST");

    // Khách chưa đăng nhập
    if (!actorRole) {
        return (
            <section aria-labelledby="apply-heading" className="flex flex-col gap-3 rounded-xl border border-secondary bg-primary p-5">
                <h2 id="apply-heading" className="text-base font-semibold text-primary">
                    Ứng tuyển bài toán
                </h2>
                <p className="text-sm text-secondary">
                    Đăng nhập bằng tài khoản sinh viên PTIT để xem mức phù hợp và gửi đơn ứng tuyển.
                </p>
                <div className="flex flex-col gap-2">
                    <Button href={`/login?next=${encodeURIComponent(`/challenges/${challengeId}`)}`} color="primary" size="md" className="w-full">
                        Đăng nhập để ứng tuyển
                    </Button>
                    <Button href="/register" color="secondary" size="sm" className="w-full">
                        Chưa có tài khoản? Đăng ký
                    </Button>
                </div>
            </section>
        );
    }

    // Doanh nghiệp / Nhà trường: xem được nhưng không có nút ứng tuyển
    if (actorRole !== "STUDENT") {
        return (
            <section aria-labelledby="apply-heading" className="flex flex-col gap-2 rounded-xl border border-secondary bg-secondary_subtle p-5">
                <h2 id="apply-heading" className="text-sm font-semibold text-primary">
                    Chế độ xem công khai
                </h2>
                <p className="text-xs leading-relaxed text-secondary">
                    Bạn đang đăng nhập với vai trò {actorRole === "COMPANY" ? "doanh nghiệp" : "nhà trường"}. Chức năng ứng tuyển chỉ dành cho tài khoản sinh viên.
                </p>
            </section>
        );
    }

    // Sinh viên đã ứng tuyển trước đó
    if (student?.existingApplication) {
        return (
            <section aria-labelledby="apply-heading" className="flex flex-col gap-3 rounded-xl border border-secondary bg-primary p-5">
                <div className="flex items-center justify-between gap-2">
                    <h2 id="apply-heading" className="text-base font-semibold text-primary">
                        Đơn ứng tuyển của bạn
                    </h2>
                    <StatusBadge kind="application" status={student.existingApplication.status} size="sm" />
                </div>
                <p className="flex items-center gap-2 text-sm text-secondary">
                    <CheckCircle className="size-4 shrink-0 text-fg-success-secondary" aria-hidden="true" />
                    Đã nộp lúc <time className="tabular">{formatDateTime(student.existingApplication.appliedAt)}</time>.
                </p>
                <Button href={`/student/applications/${student.existingApplication.id}`} color="secondary" size="sm" iconTrailing={ArrowUpRight} className="w-full">
                    Theo dõi đơn ứng tuyển
                </Button>
            </section>
        );
    }

    // Kiểm tra các lý do chặn ứng tuyển
    const blockingReasons: string[] = [];

    if (challengeStatus !== "OPEN") {
        blockingReasons.push("Bài toán hiện không trong giai đoạn nhận đơn ứng tuyển.");
    }
    if (applyDeadlinePassed) {
        blockingReasons.push("Đã quá hạn nộp đơn ứng tuyển.");
    }
    if (!student) {
        blockingReasons.push("Chưa khởi tạo hồ sơ sinh viên.");
    } else {
        if (!student.isVerified) {
            blockingReasons.push("Hồ sơ sinh viên chưa được nhà trường xác minh.");
        }
        if (student.completeness < student.minCompleteness) {
            blockingReasons.push(
                `Hồ sơ hiện đạt ${student.completeness}%, cần hoàn thiện tối thiểu ${student.minCompleteness}% để ứng tuyển.`,
            );
        }
        if (gpaFilterEnabled && minGpa !== null) {
            if (student.gpa === null || student.gpa < minGpa) {
                blockingReasons.push(`Bài toán yêu cầu GPA tối thiểu ${minGpa.toFixed(2)}.`);
            }
        }
    }

    if (blockingReasons.length > 0) {
        return (
            <section aria-labelledby="apply-heading" className="flex flex-col gap-3 rounded-xl border border-secondary bg-primary p-5">
                <div className="flex items-center gap-2">
                    <Lock01 className="size-4 text-fg-error-secondary" aria-hidden="true" />
                    <h2 id="apply-heading" className="text-base font-semibold text-primary">
                        Chưa thể ứng tuyển
                    </h2>
                </div>
                <ul className="flex flex-col gap-2 text-sm text-secondary">
                    {blockingReasons.map((reason) => (
                        <li key={reason} className="flex items-start gap-2">
                            <AlertCircle className="mt-0.5 size-4 shrink-0 text-fg-error-secondary" aria-hidden="true" />
                            <span>{reason}</span>
                        </li>
                    ))}
                </ul>
                {student && (!student.isVerified || student.completeness < student.minCompleteness) && (
                    <Button href="/student/profile" color="secondary" size="sm" iconTrailing={ArrowUpRight} className="w-full">
                        Hoàn thiện hồ sơ sinh viên
                    </Button>
                )}
            </section>
        );
    }

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (!ipTermsAccepted) {
            setFormError("Bạn cần đồng ý điều khoản sở hữu bài làm trước khi ứng tuyển.");
            return;
        }
        if (!dataProcessingAccepted) {
            setFormError("Bạn cần đồng ý xử lý dữ liệu cá nhân để nộp đơn.");
            return;
        }
        setFormError(null);
        try {
            const res = await applyMutation.run({
                challengeId,
                motivation: motivation.trim(),
                cvId: cvId || null,
                consents: {
                    dataProcessing: true,
                    ipTerms: true,
                    retainProfile,
                    termsVersion: student!.termsVersion,
                },
            });
            toast.success("Ứng tuyển thành công! Doanh nghiệp sẽ xem xét hồ sơ của bạn.");
            if (res?.applicationId) {
                router.refresh();
            } else {
                router.refresh();
            }
        } catch (err) {
            toast.error(describeError(err));
        }
    };

    return (
        <section aria-labelledby="apply-heading" className="flex flex-col gap-4 rounded-xl border border-secondary bg-primary p-5">
            <h2 id="apply-heading" className="text-base font-semibold text-primary">
                Ứng tuyển bài toán
            </h2>

            <div className="rounded-lg border border-secondary bg-secondary_subtle p-3.5 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-primary">
                    <ShieldTick className="size-4 text-brand-secondary" aria-hidden="true" />
                    Quyền sở hữu bài làm (phiên bản {ipTermsVersion}): {IP_LABEL[ipOwnership]}
                </p>
                {ipTermsHtml ? (
                    <div
                        className="prose prose-xs mt-1.5 max-w-none text-secondary"
                        dangerouslySetInnerHTML={{ __html: ipTermsHtml }}
                    />
                ) : (
                    <p className="mt-1 text-secondary">
                        Mặc định bài làm thuộc quyền sở hữu của sinh viên trừ khi có thỏa thuận khác được công bố rõ.
                    </p>
                )}
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                    <label htmlFor="apply-cv" className="text-xs font-medium text-secondary">
                        Chọn CV đính kèm
                    </label>
                    {student!.cvs.length > 0 ? (
                        <select
                            id="apply-cv"
                            value={cvId}
                            onChange={(e) => setCvId(e.target.value)}
                            className="w-full rounded-lg border border-primary bg-primary px-3 py-2 text-sm text-primary focus:border-brand focus:outline-none"
                        >
                            {student!.cvs.map((cv) => (
                                <option key={cv.id} value={cv.id}>
                                    {cv.title} ({cv.fileName}){cv.isDefault ? " · Mặc định" : ""}
                                </option>
                            ))}
                            <option value="">Không đính kèm CV</option>
                        </select>
                    ) : (
                        <p className="text-xs text-tertiary">
                            Bạn chưa tải lên CV. Bạn vẫn có thể nộp đơn bằng hồ sơ hệ thống hoặc{" "}
                            <Link href="/student/profile" className="font-medium text-brand-secondary hover:underline">
                                tải CV tại hồ sơ
                            </Link>
                            .
                        </p>
                    )}
                </div>

                <div className="flex flex-col gap-1.5">
                    <label htmlFor="apply-motivation" className="text-xs font-medium text-secondary">
                        Lời nhắn gửi doanh nghiệp (không bắt buộc)
                    </label>
                    <textarea
                        id="apply-motivation"
                        rows={3}
                        maxLength={2000}
                        value={motivation}
                        onChange={(e) => setMotivation(e.target.value)}
                        placeholder="Giới thiệu ngắn về kinh nghiệm liên quan hoặc lý do bạn quan tâm đến bài toán…"
                        className="w-full rounded-lg border border-primary bg-primary px-3 py-2 text-sm text-primary placeholder:text-placeholder focus:border-brand focus:outline-none"
                    />
                    <span className="tabular text-right text-xs text-tertiary">{motivation.length}/2000</span>
                </div>

                <div className="flex flex-col gap-3 border-t border-secondary pt-3">
                    <Checkbox
                        size="sm"
                        isSelected={ipTermsAccepted}
                        onChange={setIpTermsAccepted}
                        label="Tôi đồng ý với điều khoản sở hữu bài làm nêu trên (bắt buộc)"
                    />
                    <Checkbox
                        size="sm"
                        isSelected={dataProcessingAccepted}
                        onChange={setDataProcessingAccepted}
                        label="Tôi đồng ý cho xử lý dữ liệu hồ sơ cho đợt tuyển dụng này (bắt buộc)"
                    />
                    <Checkbox
                        size="sm"
                        isSelected={retainProfile}
                        onChange={setRetainProfile}
                        label="Cho phép doanh nghiệp lưu giữ bản sao hồ sơ cho các cơ hội khác"
                        hint="Tùy chọn, mặc định không chọn. Nếu không chọn, bản sao hồ sơ phía doanh nghiệp sẽ tự động xóa sau khi hết hạn phúc tra nếu bạn không được chọn."
                    />
                </div>

                <FieldError
                    message={
                        formError ??
                        applyMutation.fieldErrors["consents.ipTerms"] ??
                        applyMutation.fieldErrors["consents.dataProcessing"] ??
                        applyMutation.error?.message
                    }
                />

                <Button
                    type="submit"
                    color="primary"
                    size="md"
                    isLoading={applyMutation.isLoading}
                    className="w-full"
                >
                    Gửi đơn ứng tuyển
                </Button>
            </form>
        </section>
    );
}
