"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
    AlertTriangle,
    ArrowLeft,
    CheckVerified02,
    Download01,
    File06,
    Globe02,
    Lock01,
    Users01,
    XCircle,
} from "@untitledui/icons";
import { Badge, BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { TextArea } from "@/components/base/textarea/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError } from "@/components/shared/field-error";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Timeline, type TimelineItem } from "@/components/shared/timeline";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import { COMPANY_STATUS_LABEL, MEMBER_ROLE_LABEL } from "@/modules/common/labels";

export interface CompanyVerificationItem {
    id: string;
    status: string;
    licenseFileKey: string | null;
    licenseFileName: string | null;
    note: string | null;
    reviewedAt: string | null;
    createdAt: string;
}

export interface CompanyMemberItem {
    userId: string;
    memberRole: "OWNER" | "RECRUITER" | "REVIEWER";
    name: string;
    email: string;
    userStatus: string;
}

export interface CompanyDetailData {
    id: string;
    name: string;
    slug: string;
    taxCode: string | null;
    industry: string;
    size: string;
    address: string;
    website: string | null;
    description: string;
    representative: string;
    status: "PENDING" | "VERIFIED" | "REJECTED" | "SUSPENDED";
    verifiedAt: string | null;
    createdAt: string;
    challengesCount: number;
    verifications: CompanyVerificationItem[];
    members: CompanyMemberItem[];
}

type ActionKind = "verify" | "reject" | "suspend";

const USER_STATUS_META: Record<string, { label: string; color: "success" | "error" | "warning" | "gray" }> = {
    ACTIVE: { label: "Hoạt động", color: "success" },
    LOCKED: { label: "Đã khóa", color: "error" },
    PENDING_VERIFY: { label: "Chờ kích hoạt", color: "warning" },
};

export function CompanyDetailView({ company }: { company: CompanyDetailData }) {
    const router = useRouter();
    const toast = useToast();

    const [activeAction, setActiveAction] = useState<ActionKind | null>(null);
    const [noteOrReason, setNoteOrReason] = useState("");
    const [inputError, setInputError] = useState<string | null>(null);
    const [openingLicenseId, setOpeningLicenseId] = useState<string | null>(null);

    const canVerify = company.status === "PENDING" || company.status === "REJECTED" || company.status === "SUSPENDED";
    const canReject = company.status === "PENDING";
    const canSuspend = company.status === "VERIFIED";

    const licenseVerifications = company.verifications.filter((v) => Boolean(v.licenseFileKey));

    const handleOpenLicense = async (verificationId: string) => {
        setOpeningLicenseId(verificationId);
        try {
            const res = await apiFetch<{ url: string }>(
                `/api/v1/files/sign?kind=license&id=${encodeURIComponent(verificationId)}`,
            );
            if (res?.url) {
                window.open(res.url, "_blank", "noopener,noreferrer");
            }
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setOpeningLicenseId(null);
        }
    };

    const openAction = (kind: ActionKind) => {
        setActiveAction(kind);
        setNoteOrReason("");
        setInputError(null);
    };

    const handleConfirmAction = async () => {
        if (!activeAction) return;
        const trimmed = noteOrReason.trim();
        if ((activeAction === "reject" || activeAction === "suspend") && !trimmed) {
            setInputError("Bắt buộc nhập lý do.");
            throw new Error("Vui lòng nhập lý do trước khi xác nhận.");
        }

        const endpointMap: Record<ActionKind, string> = {
            verify: `/api/v1/school/companies/${company.id}/verify`,
            reject: `/api/v1/school/companies/${company.id}/reject`,
            suspend: `/api/v1/school/companies/${company.id}/suspend`,
        };
        const body = activeAction === "verify" ? { note: trimmed || undefined } : { reason: trimmed };

        await apiFetch(endpointMap[activeAction], { method: "POST", body });

        const successMsg: Record<ActionKind, string> = {
            verify: "Đã xác minh doanh nghiệp thành công.",
            reject: "Đã từ chối hồ sơ xác minh doanh nghiệp.",
            suspend: "Đã tạm khóa doanh nghiệp.",
        };
        toast.success(successMsg[activeAction]);
        setActiveAction(null);
        router.refresh();
    };

    const timelineItems: TimelineItem[] = company.verifications.map((v) => {
        const label = COMPANY_STATUS_LABEL[v.status as keyof typeof COMPANY_STATUS_LABEL]?.label ?? v.status;
        return {
            id: v.id,
            title: `Trạng thái: ${label}${v.licenseFileName ? ` · Tệp: ${v.licenseFileName}` : ""}`,
            at: v.reviewedAt ?? v.createdAt,
            reason: v.note,
        };
    });

    const dialogConfig =
        activeAction === "verify"
            ? {
                  title: "Xác minh doanh nghiệp",
                  confirmLabel: "Xác minh",
                  destructive: false,
                  description: `Doanh nghiệp "${company.name}" sẽ được phép tạo và gửi duyệt bài toán tuyển chọn.`,
                  fieldLabel: "Ghi chú xác minh (tùy chọn)",
                  placeholder: "Ví dụ: Đã đối chiếu giấy phép đăng ký kinh doanh và mã số thuế.",
              }
            : activeAction === "reject"
              ? {
                    title: "Từ chối xác minh doanh nghiệp",
                    confirmLabel: "Từ chối",
                    destructive: true,
                    description: `Từ chối hồ sơ xác minh của "${company.name}". Doanh nghiệp sẽ nhận được thông báo kèm lý do.`,
                    fieldLabel: "Lý do từ chối *",
                    placeholder: "Ví dụ: Giấy phép kinh doanh mờ, mã số thuế không khớp...",
                }
              : activeAction === "suspend"
                ? {
                      title: "Tạm khóa doanh nghiệp",
                      confirmLabel: "Tạm khóa",
                      destructive: true,
                      description: `Doanh nghiệp "${company.name}" sẽ không thể đăng bài toán mới trong thời gian bị tạm khóa.`,
                      fieldLabel: "Lý do tạm khóa *",
                      placeholder: "Ví dụ: Vi phạm quy định công bố kết quả quá hạn nhiều lần...",
                  }
                : null;

    return (
        <div className="flex flex-col gap-6">
            <div>
                <Button href="/school/companies" color="tertiary" size="sm" iconLeading={ArrowLeft}>
                    Quay lại danh sách doanh nghiệp
                </Button>
            </div>

            <PageHeader
                title={company.name}
                description={
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>MST: {company.taxCode || "Chưa cập nhật"}</span>
                        {company.industry && <span>· {company.industry}</span>}
                        <span className="tabular">· {formatNumber(company.challengesCount)} bài toán</span>
                    </span>
                }
                badge={<StatusBadge kind="company" status={company.status} size="md" />}
                actions={
                    <>
                        {canReject && (
                            <Button
                                color="secondary-destructive"
                                size="md"
                                iconLeading={XCircle}
                                onClick={() => openAction("reject")}
                            >
                                Từ chối
                            </Button>
                        )}
                        {canSuspend && (
                            <Button
                                color="secondary-destructive"
                                size="md"
                                iconLeading={Lock01}
                                onClick={() => openAction("suspend")}
                            >
                                Tạm khóa
                            </Button>
                        )}
                        {canVerify && (
                            <Button
                                color="primary"
                                size="md"
                                iconLeading={CheckVerified02}
                                onClick={() => openAction("verify")}
                            >
                                Xác minh
                            </Button>
                        )}
                    </>
                }
            />

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                {/* Cột trái: Hồ sơ doanh nghiệp + Giấy phép + Thành viên */}
                <div className="flex flex-col gap-6 xl:col-span-8">
                    <section className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                        <h2 className="text-md font-semibold text-primary">Thông tin hồ sơ doanh nghiệp</h2>
                        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <InfoRow label="Mã số thuế" value={company.taxCode || "—"} />
                            <InfoRow label="Người đại diện" value={company.representative || "—"} />
                            <InfoRow label="Ngành nghề" value={company.industry || "—"} />
                            <InfoRow label="Quy mô nhân sự" value={company.size || "—"} />
                            <InfoRow label="Địa chỉ" value={company.address || "—"} />
                            <InfoRow
                                label="Website"
                                value={
                                    company.website ? (
                                        <a
                                            href={company.website}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 font-medium text-brand-secondary hover:underline"
                                        >
                                            <Globe02 className="size-4" aria-hidden="true" />
                                            {company.website}
                                        </a>
                                    ) : (
                                        "—"
                                    )
                                }
                            />
                            <InfoRow label="Ngày đăng ký" value={<span className="tabular">{formatDateTime(company.createdAt)}</span>} />
                            <InfoRow
                                label="Ngày xác minh gần nhất"
                                value={<span className="tabular">{formatDateTime(company.verifiedAt)}</span>}
                            />
                        </dl>

                        {company.description && (
                            <div className="flex flex-col gap-1 border-t border-secondary pt-4">
                                <h3 className="text-xs font-medium text-tertiary">Giới thiệu doanh nghiệp</h3>
                                <p className="whitespace-pre-wrap text-sm text-secondary">{company.description}</p>
                            </div>
                        )}
                    </section>

                    {/* Giấy phép kinh doanh */}
                    <section className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                        <div className="flex flex-col gap-0.5">
                            <h2 className="text-md font-semibold text-primary">Giấy phép đăng ký kinh doanh</h2>
                            <p className="text-sm text-tertiary">
                                Tệp giấy phép được mở qua liên kết ký tạm thời (hiệu lực 5 phút) để đảm bảo an toàn tài liệu.
                            </p>
                        </div>

                        {licenseVerifications.length === 0 ? (
                            <div className="flex items-center gap-2 rounded-lg border border-warning_subtle bg-warning-primary/40 p-3 text-sm text-warning-primary">
                                <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                                <span>Doanh nghiệp chưa tải lên tệp giấy phép kinh doanh nào.</span>
                            </div>
                        ) : (
                            <ul className="divide-y divide-secondary rounded-xl border border-secondary bg-primary">
                                {licenseVerifications.map((ver) => (
                                    <li
                                        key={ver.id}
                                        className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                                    >
                                        <div className="flex min-w-0 items-center gap-3">
                                            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-fg-quaternary">
                                                <File06 className="size-4" aria-hidden="true" />
                                            </span>
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-medium text-primary">
                                                    {ver.licenseFileName || "Giấy phép kinh doanh"}
                                                </p>
                                                <p className="tabular text-xs text-tertiary">
                                                    Tải lên lúc {formatDateTime(ver.createdAt)}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-2">
                                            <StatusBadge kind="company" status={ver.status} size="sm" />
                                            <Button
                                                color="secondary"
                                                size="sm"
                                                iconLeading={Download01}
                                                isLoading={openingLicenseId === ver.id}
                                                onClick={() => handleOpenLicense(ver.id)}
                                            >
                                                Xem giấy phép
                                            </Button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    {/* Danh sách thành viên */}
                    <section className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-md font-semibold text-primary">Thành viên doanh nghiệp</h2>
                            <Badge color="gray" size="sm">
                                <span className="tabular">{formatNumber(company.members.length)} thành viên</span>
                            </Badge>
                        </div>

                        {company.members.length === 0 ? (
                            <EmptyState
                                icon={Users01}
                                title="Chưa có thành viên nào"
                                description="Doanh nghiệp chưa có tài khoản thành viên liên kết."
                                className="py-6"
                            />
                        ) : (
                            <div className="overflow-x-auto rounded-xl border border-secondary">
                                <table className="w-full border-collapse text-left text-sm">
                                    <thead>
                                        <tr className="border-b border-secondary bg-secondary_subtle text-xs font-semibold text-tertiary">
                                            <th scope="col" className="px-4 py-3">Họ tên</th>
                                            <th scope="col" className="px-4 py-3">Email</th>
                                            <th scope="col" className="px-4 py-3">Vai trò</th>
                                            <th scope="col" className="px-4 py-3">Tài khoản</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-secondary bg-primary">
                                        {company.members.map((m) => {
                                            const statusMeta = USER_STATUS_META[m.userStatus] ?? {
                                                label: m.userStatus,
                                                color: "gray" as const,
                                            };
                                            return (
                                                <tr key={m.userId}>
                                                    <td className="px-4 py-3 font-medium text-primary">{m.name}</td>
                                                    <td className="px-4 py-3 text-secondary">{m.email}</td>
                                                    <td className="px-4 py-3">
                                                        <Badge color="gray" size="sm">
                                                            {MEMBER_ROLE_LABEL[m.memberRole] ?? m.memberRole}
                                                        </Badge>
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <BadgeWithIcon color={statusMeta.color} size="sm" iconLeading={CheckVerified02}>
                                                            {statusMeta.label}
                                                        </BadgeWithIcon>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>
                </div>

                {/* Cột phải: Lịch sử xác minh */}
                <aside className="flex flex-col gap-6 xl:col-span-4">
                    <section className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                        <h2 className="text-md font-semibold text-primary">Lịch sử xác minh</h2>
                        <Timeline items={timelineItems} label="Lịch sử xác minh doanh nghiệp" />
                    </section>
                </aside>
            </div>

            {dialogConfig && (
                <ConfirmDialog
                    isOpen={activeAction !== null}
                    onOpenChange={(open) => {
                        if (!open) {
                            setActiveAction(null);
                            setInputError(null);
                        }
                    }}
                    title={dialogConfig.title}
                    confirmLabel={dialogConfig.confirmLabel}
                    destructive={dialogConfig.destructive}
                    description={
                        <div className="flex flex-col gap-3">
                            <p>{dialogConfig.description}</p>
                            <div className="flex flex-col gap-1">
                                <TextArea
                                    label={dialogConfig.fieldLabel}
                                    placeholder={dialogConfig.placeholder}
                                    rows={3}
                                    value={noteOrReason}
                                    onChange={(val) => {
                                        setNoteOrReason(val);
                                        if (inputError) setInputError(null);
                                    }}
                                    isInvalid={Boolean(inputError)}
                                />
                                <FieldError message={inputError} />
                            </div>
                        </div>
                    }
                    onConfirm={handleConfirmAction}
                />
            )}
        </div>
    );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-0.5">
            <dt className="text-xs font-medium text-tertiary">{label}</dt>
            <dd className="text-sm text-primary">{value}</dd>
        </div>
    );
}
