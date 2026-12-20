"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Building07, InfoCircle } from "@untitledui/icons";
import { Avatar } from "@/components/base/avatar/avatar";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { TextArea } from "@/components/base/textarea/textarea";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter, FormSection } from "@/components/shared/form-section";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { describeError, useApiMutation } from "@/components/shared/use-api";
import { formatNumber } from "@/lib/datetime";
import type { CompanyStatus, MemberRole } from "@/modules/common/enums";
import { MEMBER_ROLE_LABEL } from "@/modules/common/labels";
import {
    CompanyVerificationPanel,
    type CompanyVerificationItem,
} from "./company-verification-panel";

export interface CompanyProfileData {
    company: {
        id: string;
        name: string;
        slug: string;
        description: string;
        industry: string;
        size: string;
        address: string;
        website: string | null;
        logoUrl: string | null;
        taxCode: string | null;
        representative: string | null;
        status: CompanyStatus;
        verifiedAt: string | null;
    };
    memberRole: MemberRole;
    stats: {
        onTimeResultRate: number | null;
        onTimeCount: number;
        duePassedCount: number;
        hiredStudentsCount: number;
        openChallengesCount: number;
    };
    verifications: CompanyVerificationItem[];
}

interface ProfileFormState {
    name: string;
    taxCode: string;
    representative: string;
    industry: string;
    size: string;
    address: string;
    website: string;
    logoUrl: string;
    description: string;
}

function initialFormState(c: CompanyProfileData["company"]): ProfileFormState {
    return {
        name: c.name ?? "",
        taxCode: c.taxCode ?? "",
        representative: c.representative ?? "",
        industry: c.industry ?? "",
        size: c.size ?? "",
        address: c.address ?? "",
        website: c.website ?? "",
        logoUrl: c.logoUrl ?? "",
        description: c.description ?? "",
    };
}

const subscribeNoop = () => () => {};

function readStoredDraft(draftKey: string): Partial<ProfileFormState> | null {
    try {
        const raw = window.localStorage.getItem(draftKey);
        if (!raw) return null;
        return JSON.parse(raw) as Partial<ProfileFormState>;
    } catch {
        return null;
    }
}

export function CompanyProfileView({ data }: { data: CompanyProfileData }) {
    const router = useRouter();
    const toast = useToast();
    const isOwner = data.memberRole === "OWNER";
    const draftKey = `jobconnect:company-profile-draft:${data.company.id}`;

    const [form, setForm] = useState<ProfileFormState>(() => initialFormState(data.company));
    const [draftDismissed, setDraftDismissed] = useState(false);

    const hasStoredDraft = useSyncExternalStore(
        subscribeNoop,
        () => (isOwner ? window.localStorage.getItem(draftKey) !== null : false),
        () => false,
    );

    const mutation = useApiMutation<Record<string, unknown>, unknown>("/api/v1/company/profile", "PATCH");

    const updateField = <K extends keyof ProfileFormState>(key: K, value: ProfileFormState[K]) => {
        setForm((prev) => {
            const next = { ...prev, [key]: value };
            if (isOwner) {
                try {
                    window.localStorage.setItem(draftKey, JSON.stringify(next));
                } catch {
                    // Bỏ qua khi trình duyệt chặn storage
                }
            }
            return next;
        });
    };

    const handleRestoreDraft = () => {
        const stored = readStoredDraft(draftKey);
        if (stored) {
            setForm((prev) => ({ ...prev, ...stored }));
            toast.info("Đã khôi phục bản nháp chưa lưu.");
        }
        setDraftDismissed(true);
    };

    const handleDiscardDraft = () => {
        try {
            window.localStorage.removeItem(draftKey);
        } catch {
            // Bỏ qua
        }
        setForm(initialFormState(data.company));
        setDraftDismissed(true);
        mutation.reset();
    };

    const handleSaveProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!isOwner) return;

        const payload = {
            name: form.name.trim(),
            taxCode: form.taxCode.trim() ? form.taxCode.trim() : null,
            representative: form.representative.trim() ? form.representative.trim() : null,
            industry: form.industry.trim(),
            size: form.size.trim(),
            address: form.address.trim(),
            website: form.website.trim() ? form.website.trim() : null,
            logoUrl: form.logoUrl.trim() ? form.logoUrl.trim() : null,
            description: form.description.trim(),
        };

        try {
            await mutation.run(payload);
            try {
                window.localStorage.removeItem(draftKey);
            } catch {
                // Bỏ qua
            }
            setDraftDismissed(true);
            toast.success("Đã lưu thông tin hồ sơ doanh nghiệp.");
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
        }
    };

    const validLogoPreview = form.logoUrl.trim().startsWith("https://") ? form.logoUrl.trim() : null;

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Hồ sơ & xác minh doanh nghiệp"
                description="Cập nhật thông tin hiển thị công khai với sinh viên và quản lý hồ sơ pháp lý xác minh với nhà trường."
                badge={<StatusBadge kind="company" status={data.company.status} size="md" />}
                actions={
                    <Button
                        href={`/companies/${data.company.slug}`}
                        color="secondary"
                        size="md"
                        iconTrailing={ArrowUpRight}
                    >
                        Xem hồ sơ công khai
                    </Button>
                }
            />

            {/* Tóm tắt uy tín hiển thị trên hồ sơ công khai */}
            <div className="grid grid-cols-1 gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary sm:grid-cols-3">
                <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-tertiary">Tỷ lệ công bố kết quả đúng hạn</span>
                    <span className="tabular text-lg font-semibold text-primary">
                        {data.stats.onTimeResultRate !== null
                            ? `${formatNumber(data.stats.onTimeResultRate * 100, 1)}%`
                            : "Chưa có dữ liệu"}
                    </span>
                    <span className="text-xs text-tertiary">
                        {formatNumber(data.stats.onTimeCount)}/{formatNumber(data.stats.duePassedCount)} bài toán đã đến hạn
                    </span>
                </div>
                <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-tertiary">Sinh viên đã tuyển chọn</span>
                    <span className="tabular text-lg font-semibold text-primary">
                        {formatNumber(data.stats.hiredStudentsCount)}
                    </span>
                    <span className="text-xs text-tertiary">Tính trên các bài toán đã hoàn tất</span>
                </div>
                <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-tertiary">Bài toán đang nhận đơn</span>
                    <span className="tabular text-lg font-semibold text-primary">
                        {formatNumber(data.stats.openChallengesCount)}
                    </span>
                    <span className="text-xs text-tertiary">Hiển thị công khai tại /companies/{data.company.slug}</span>
                </div>
            </div>

            {!isOwner && (
                <div className="flex items-start gap-3 rounded-xl bg-secondary p-4 ring-1 ring-secondary">
                    <InfoCircle className="mt-0.5 size-5 shrink-0 text-fg-quaternary" aria-hidden="true" />
                    <p className="text-sm text-secondary">
                        Bạn đang truy cập với vai trò <span className="font-semibold text-primary">{MEMBER_ROLE_LABEL[data.memberRole]}</span>. Chỉ Chủ sở hữu (OWNER) mới có thể chỉnh sửa hồ sơ công ty hoặc gửi yêu cầu xác minh.
                    </p>
                </div>
            )}

            {hasStoredDraft && !draftDismissed && isOwner && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-secondary p-3.5 ring-1 ring-secondary">
                    <p className="text-sm text-secondary">Có bản nháp chưa lưu từ phiên làm việc trước.</p>
                    <div className="flex items-center gap-2">
                        <Button type="button" color="secondary" size="sm" onClick={handleRestoreDraft}>
                            Khôi phục bản nháp
                        </Button>
                        <Button type="button" color="tertiary" size="sm" onClick={handleDiscardDraft}>
                            Xóa nháp
                        </Button>
                    </div>
                </div>
            )}

            {/* Form thông tin công ty */}
            <form onSubmit={handleSaveProfile} className="rounded-xl bg-primary px-5 shadow-xs ring-1 ring-secondary">
                <FormSection
                    title="Thông tin cơ bản"
                    description="Tên doanh nghiệp, lĩnh vực hoạt động và quy mô nhân sự hiển thị trên trang công khai."
                    example="Công nghệ thông tin · 51–200 nhân sự"
                >
                    <div className="flex flex-col gap-1">
                        <Input
                            label="Tên doanh nghiệp"
                            placeholder="Công ty Cổ phần Công nghệ ABC"
                            value={form.name}
                            onChange={(val) => updateField("name", val)}
                            isRequired
                            isDisabled={!isOwner || mutation.isLoading}
                            isInvalid={Boolean(mutation.fieldErrors.name)}
                        />
                        <FieldError message={mutation.fieldErrors.name} />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1">
                            <Input
                                label="Mã số thuế"
                                placeholder="0101234567"
                                value={form.taxCode}
                                onChange={(val) => updateField("taxCode", val)}
                                isDisabled={!isOwner || mutation.isLoading}
                                isInvalid={Boolean(mutation.fieldErrors.taxCode)}
                            />
                            <FieldError message={mutation.fieldErrors.taxCode} />
                        </div>

                        <div className="flex flex-col gap-1">
                            <Input
                                label="Người đại diện"
                                placeholder="Nguyễn Văn A"
                                value={form.representative}
                                onChange={(val) => updateField("representative", val)}
                                isDisabled={!isOwner || mutation.isLoading}
                                isInvalid={Boolean(mutation.fieldErrors.representative)}
                            />
                            <FieldError message={mutation.fieldErrors.representative} />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1">
                            <Input
                                label="Lĩnh vực hoạt động"
                                placeholder="Phần mềm & Trí tuệ nhân tạo"
                                value={form.industry}
                                onChange={(val) => updateField("industry", val)}
                                isRequired
                                isDisabled={!isOwner || mutation.isLoading}
                                isInvalid={Boolean(mutation.fieldErrors.industry)}
                            />
                            <FieldError message={mutation.fieldErrors.industry} />
                        </div>

                        <div className="flex flex-col gap-1">
                            <Input
                                label="Quy mô nhân sự"
                                placeholder="51–200 nhân sự"
                                value={form.size}
                                onChange={(val) => updateField("size", val)}
                                isRequired
                                isDisabled={!isOwner || mutation.isLoading}
                                isInvalid={Boolean(mutation.fieldErrors.size)}
                            />
                            <FieldError message={mutation.fieldErrors.size} />
                        </div>
                    </div>

                    <div className="flex flex-col gap-1">
                        <Input
                            label="Địa chỉ trụ sở"
                            placeholder="Tầng 12, Tòa nhà ..., Quận Cầu Giấy, Hà Nội"
                            value={form.address}
                            onChange={(val) => updateField("address", val)}
                            isDisabled={!isOwner || mutation.isLoading}
                            isInvalid={Boolean(mutation.fieldErrors.address)}
                        />
                        <FieldError message={mutation.fieldErrors.address} />
                    </div>
                </FormSection>

                <FormSection
                    title="Thương hiệu & giới thiệu"
                    description="Liên kết website chính thức, logo và mô tả ngắn giúp sinh viên hiểu về môi trường làm việc."
                    example="https://company.vn"
                >
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1">
                            <Input
                                label="Website"
                                placeholder="https://company.vn"
                                value={form.website}
                                onChange={(val) => updateField("website", val)}
                                isDisabled={!isOwner || mutation.isLoading}
                                isInvalid={Boolean(mutation.fieldErrors.website)}
                                hint="Bắt đầu bằng https://"
                            />
                            <FieldError message={mutation.fieldErrors.website} />
                        </div>

                        <div className="flex flex-col gap-1">
                            <Input
                                label="Đường dẫn logo (HTTPS)"
                                placeholder="https://company.vn/logo.png"
                                value={form.logoUrl}
                                onChange={(val) => updateField("logoUrl", val)}
                                isDisabled={!isOwner || mutation.isLoading}
                                isInvalid={Boolean(mutation.fieldErrors.logoUrl)}
                            />
                            <FieldError message={mutation.fieldErrors.logoUrl} />
                        </div>
                    </div>

                    <div className="flex items-center gap-3 rounded-lg bg-secondary p-3">
                        {validLogoPreview ? (
                            <Avatar src={validLogoPreview} alt={form.name || "Logo doanh nghiệp"} size="lg" />
                        ) : (
                            <span className="flex size-12 items-center justify-center rounded-full bg-primary text-fg-quaternary ring-1 ring-secondary">
                                <Building07 className="size-6" aria-hidden="true" />
                            </span>
                        )}
                        <div className="flex flex-col gap-0.5 text-sm">
                            <span className="font-medium text-primary">{form.name || "Tên doanh nghiệp"}</span>
                            <span className="text-xs text-tertiary">
                                {validLogoPreview ? "Xem trước ảnh đại diện từ đường dẫn logo" : "Nhập đường dẫn https:// để hiển thị logo doanh nghiệp"}
                            </span>
                        </div>
                    </div>

                    <div className="flex flex-col gap-1">
                        <TextArea
                            label="Giới thiệu doanh nghiệp"
                            placeholder="Mô tả sản phẩm chính, đội ngũ kỹ thuật, văn hóa làm việc và cơ hội phát triển cho sinh viên thực tập..."
                            rows={5}
                            value={form.description}
                            onChange={(val) => updateField("description", val)}
                            isDisabled={!isOwner || mutation.isLoading}
                            isInvalid={Boolean(mutation.fieldErrors.description)}
                        />
                        <div className="flex items-center justify-between gap-2">
                            <FieldError message={mutation.fieldErrors.description} />
                            <CharCounter value={form.description} max={5000} className="ml-auto" />
                        </div>
                    </div>

                    {mutation.error && <FieldError message={describeError(mutation.error)} />}

                    {isOwner && (
                        <div className="flex justify-end gap-3 pt-1">
                            <Button
                                type="button"
                                color="secondary"
                                size="md"
                                isDisabled={mutation.isLoading}
                                onClick={handleDiscardDraft}
                            >
                                Đặt lại
                            </Button>
                            <Button type="submit" color="primary" size="md" isLoading={mutation.isLoading}>
                                Lưu thông tin
                            </Button>
                        </div>
                    )}
                </FormSection>
            </form>

            {/* Xác minh doanh nghiệp */}
            <CompanyVerificationPanel
                companyId={data.company.id}
                companyStatus={data.company.status}
                verifiedAt={data.company.verifiedAt}
                initialTaxCode={data.company.taxCode}
                initialRepresentative={data.company.representative}
                verifications={data.verifications}
                isOwner={isOwner}
            />
        </div>
    );
}
