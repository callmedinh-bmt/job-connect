"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { InfoCircle, Shield01, Trash01, UserPlus01, Users01 } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Select, type SelectItemType } from "@/components/base/select/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError } from "@/components/shared/field-error";
import { PageHeader } from "@/components/shared/page-header";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError, useApiMutation } from "@/components/shared/use-api";
import { formatDate } from "@/lib/datetime";
import { MEMBER_ROLES, USER_STATUS, type MemberRole } from "@/modules/common/enums";

type UserStatus = (typeof USER_STATUS)[number];
import { MEMBER_ROLE_LABEL } from "@/modules/common/labels";

export interface CompanyMemberItem {
    id: string;
    userId: string;
    name: string;
    email: string;
    role: MemberRole;
    status: UserStatus;
    createdAt: string;
}

interface CompanyMembersViewProps {
    companyName: string;
    currentUserId: string;
    currentMemberRole: MemberRole;
    members: CompanyMemberItem[];
}

const ROLE_OPTIONS: SelectItemType[] = MEMBER_ROLES.map((role) => ({
    id: role,
    label: MEMBER_ROLE_LABEL[role],
}));

const ROLE_BADGE_COLOR: Record<MemberRole, "brand" | "blue" | "gray"> = {
    OWNER: "brand",
    RECRUITER: "blue",
    REVIEWER: "gray",
};

export function CompanyMembersView({
    companyName,
    currentUserId,
    currentMemberRole,
    members,
}: CompanyMembersViewProps) {
    const router = useRouter();
    const toast = useToast();
    const isOwner = currentMemberRole === "OWNER";
    const ownerCount = members.filter((m) => m.role === "OWNER").length;

    const [inviteEmail, setInviteEmail] = useState("");
    const [inviteRole, setInviteRole] = useState<MemberRole>("RECRUITER");
    const inviteMutation = useApiMutation<{ email: string; role: MemberRole }, unknown>("/api/v1/company/members", "POST");

    const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
    const [removeTarget, setRemoveTarget] = useState<CompanyMemberItem | null>(null);

    const handleInvite = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!isOwner) return;
        const email = inviteEmail.trim().toLowerCase();
        if (!email) return;

        try {
            await inviteMutation.run({ email, role: inviteRole });
            setInviteEmail("");
            setInviteRole("RECRUITER");
            toast.success(`Đã thêm thành viên ${email} vào doanh nghiệp.`);
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
        }
    };

    const handleRoleChange = async (member: CompanyMemberItem, nextRole: MemberRole) => {
        if (!isOwner || member.role === nextRole) return;
        setUpdatingUserId(member.userId);
        try {
            await apiFetch("/api/v1/company/members", {
                method: "PATCH",
                body: { userId: member.userId, role: nextRole },
            });
            toast.success(`Đã đổi vai trò của ${member.name} thành ${MEMBER_ROLE_LABEL[nextRole]}.`);
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setUpdatingUserId(null);
        }
    };

    const handleRemoveConfirm = async () => {
        if (!removeTarget) return;
        await apiFetch(`/api/v1/company/members?userId=${encodeURIComponent(removeTarget.userId)}`, {
            method: "DELETE",
        });
        toast.success(`Đã xóa ${removeTarget.name} khỏi doanh nghiệp.`);
        router.refresh();
    };

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Thành viên doanh nghiệp"
                description={`Quản lý tài khoản cộng tác và phân quyền tuyển dụng, chấm bài tại ${companyName}.`}
                badge={
                    <Badge color={ROLE_BADGE_COLOR[currentMemberRole]} size="md">
                        Vai trò của bạn: {MEMBER_ROLE_LABEL[currentMemberRole]}
                    </Badge>
                }
            />

            {/* Giải thích 3 quyền */}
            <div className="grid grid-cols-1 gap-4 rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary md:grid-cols-3">
                <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                        <Shield01 className="size-4 text-fg-brand-primary" aria-hidden="true" />
                        <span className="text-sm font-semibold text-primary">Chủ sở hữu (OWNER)</span>
                    </div>
                    <p className="text-xs text-tertiary">
                        Toàn quyền quản lý hồ sơ, xác minh doanh nghiệp, thành viên, bài toán và công bố kết quả.
                    </p>
                </div>
                <div className="flex flex-col gap-1">
                    <span className="text-sm font-semibold text-primary">Tuyển dụng (RECRUITER)</span>
                    <p className="text-xs text-tertiary">
                        Tạo và quản lý bài toán, lọc hồ sơ, sắp lịch phỏng vấn và chọn ứng viên.
                    </p>
                </div>
                <div className="flex flex-col gap-1">
                    <span className="text-sm font-semibold text-primary">Người chấm (REVIEWER)</span>
                    <p className="text-xs text-tertiary">
                        Chấm điểm các bài nộp được phân công theo tiêu chí và ghi nhận xét cho sinh viên.
                    </p>
                </div>
            </div>

            {!isOwner ? (
                <div className="flex items-start gap-3 rounded-xl bg-secondary p-4 ring-1 ring-secondary">
                    <InfoCircle className="mt-0.5 size-5 shrink-0 text-fg-quaternary" aria-hidden="true" />
                    <p className="text-sm text-secondary">
                        Chỉ Chủ sở hữu (OWNER) mới có thể mời thành viên mới, thay đổi vai trò hoặc xóa thành viên khỏi doanh nghiệp.
                    </p>
                </div>
            ) : (
                <form
                    onSubmit={handleInvite}
                    className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary"
                >
                    <div className="flex flex-col gap-0.5">
                        <h2 className="text-md font-semibold text-primary">Thêm thành viên mới</h2>
                        <p className="text-sm text-tertiary">
                            Nhập email của tài khoản doanh nghiệp đã đăng ký trên JobConnect để thêm vào nhóm làm việc.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_14rem_auto] md:items-start">
                        <div className="flex flex-col gap-1">
                            <Input
                                label="Email thành viên"
                                type="email"
                                placeholder="hr@company.vn"
                                value={inviteEmail}
                                onChange={(val) => {
                                    setInviteEmail(val);
                                    if (inviteMutation.error) inviteMutation.reset();
                                }}
                                isRequired
                                isDisabled={inviteMutation.isLoading}
                                isInvalid={Boolean(inviteMutation.fieldErrors.email)}
                            />
                            <FieldError message={inviteMutation.fieldErrors.email} />
                        </div>

                        <Select
                            label="Vai trò"
                            items={ROLE_OPTIONS}
                            selectedKey={inviteRole}
                            onSelectionChange={(key) => {
                                if (typeof key === "string") setInviteRole(key as MemberRole);
                            }}
                            isDisabled={inviteMutation.isLoading}
                        >
                            {(item) => <Select.Item id={item.id}>{item.label}</Select.Item>}
                        </Select>

                        <div className="md:pt-6">
                            <Button
                                type="submit"
                                color="primary"
                                size="md"
                                iconLeading={UserPlus01}
                                isLoading={inviteMutation.isLoading}
                                className="w-full md:w-auto"
                            >
                                Thêm thành viên
                            </Button>
                        </div>
                    </div>

                    {inviteMutation.error && !inviteMutation.fieldErrors.email && (
                        <FieldError message={describeError(inviteMutation.error)} />
                    )}
                </form>
            )}

            {/* Bảng danh sách thành viên */}
            <section
                aria-labelledby="members-list-heading"
                className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary"
            >
                <div className="flex items-center justify-between gap-2">
                    <h2 id="members-list-heading" className="text-md font-semibold text-primary">
                        Danh sách thành viên ({members.length})
                    </h2>
                </div>

                {members.length === 0 ? (
                    <EmptyState
                        icon={Users01}
                        title="Chưa có thành viên nào"
                        description="Thêm đồng nghiệp tuyển dụng hoặc người chấm bài để cùng vận hành các bài toán."
                        className="py-8"
                    />
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                            <thead>
                                <tr className="border-b border-secondary text-xs font-medium text-tertiary">
                                    <th scope="col" className="py-3 pr-4">Thành viên</th>
                                    <th scope="col" className="px-3 py-3">Vai trò</th>
                                    <th scope="col" className="px-3 py-3">Trạng thái</th>
                                    <th scope="col" className="px-3 py-3">Ngày tham gia</th>
                                    {isOwner && <th scope="col" className="py-3 pl-3 text-right">Thao tác</th>}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-secondary">
                                {members.map((member) => {
                                    const isSelf = member.userId === currentUserId;
                                    const isSoleOwner = member.role === "OWNER" && ownerCount <= 1;
                                    const busy = updatingUserId === member.userId;

                                    return (
                                        <tr key={member.id} className="hover:bg-primary_hover">
                                            <td className="py-3.5 pr-4">
                                                <div className="flex flex-col gap-0.5">
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-semibold text-primary">{member.name}</span>
                                                        {isSelf && (
                                                            <Badge color="gray" size="sm">
                                                                Bạn
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    <span className="text-xs text-tertiary">{member.email}</span>
                                                </div>
                                            </td>
                                            <td className="px-3 py-3.5">
                                                {isOwner ? (
                                                    <div className="w-44">
                                                        <Select
                                                            aria-label={`Vai trò của ${member.name}`}
                                                            size="sm"
                                                            items={ROLE_OPTIONS}
                                                            selectedKey={member.role}
                                                            isDisabled={busy || isSoleOwner}
                                                            onSelectionChange={(key) => {
                                                                if (typeof key === "string") {
                                                                    void handleRoleChange(member, key as MemberRole);
                                                                }
                                                            }}
                                                        >
                                                            {(item) => <Select.Item id={item.id}>{item.label}</Select.Item>}
                                                        </Select>
                                                    </div>
                                                ) : (
                                                    <Badge color={ROLE_BADGE_COLOR[member.role]} size="sm">
                                                        {MEMBER_ROLE_LABEL[member.role]}
                                                    </Badge>
                                                )}
                                            </td>
                                            <td className="px-3 py-3.5">
                                                <Badge color={member.status === "ACTIVE" ? "success" : "error"} size="sm">
                                                    {member.status === "ACTIVE" ? "Hoạt động" : "Đã khóa"}
                                                </Badge>
                                            </td>
                                            <td className="tabular px-3 py-3.5 text-secondary">
                                                {formatDate(member.createdAt)}
                                            </td>
                                            {isOwner && (
                                                <td className="py-3.5 pl-3 text-right">
                                                    <Button
                                                        type="button"
                                                        color="tertiary-destructive"
                                                        size="sm"
                                                        iconLeading={Trash01}
                                                        isDisabled={busy || isSoleOwner}
                                                        onClick={() => setRemoveTarget(member)}
                                                    >
                                                        Xóa
                                                    </Button>
                                                </td>
                                            )}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            <ConfirmDialog
                isOpen={removeTarget !== null}
                onOpenChange={(open) => !open && setRemoveTarget(null)}
                title="Xóa thành viên khỏi doanh nghiệp?"
                description={
                    removeTarget ? (
                        <>
                            Thành viên <span className="font-semibold text-primary">{removeTarget.name}</span> ({removeTarget.email}) sẽ không còn quyền truy cập vào các bài toán và dữ liệu của {companyName}.
                        </>
                    ) : null
                }
                confirmLabel="Xóa thành viên"
                destructive
                onConfirm={handleRemoveConfirm}
            />
        </div>
    );
}
