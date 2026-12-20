"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle, Download01, ShieldTick, Trash01, XCircle } from "@untitledui/icons";
import { Dialog, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { Badge, BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Toggle } from "@/components/base/toggle/toggle";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError } from "@/components/shared/field-error";
import { FormSection } from "@/components/shared/form-section";
import { PageHeader } from "@/components/shared/page-header";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime } from "@/lib/datetime";
import type { ConsentType, NotificationType } from "@/modules/common/enums";

export interface ConsentRecord {
    id: string;
    type: ConsentType;
    granted: boolean;
    termsVersion: string;
    grantedAt: string;
}

export interface NotificationPrefRecord {
    type: NotificationType;
    email: boolean;
    inApp: boolean;
}

export interface StudentSettingsData {
    user: {
        id: string;
        name: string;
        email: string;
        emailVerified: boolean;
        createdAt: string;
        lastLoginAt: string | null;
    };
    privacy: {
        shareResultsEnabled: boolean;
        aiScoreVisible: boolean;
    };
    notificationPreferences: NotificationPrefRecord[];
    consents: ConsentRecord[];
}

const CONSENT_TYPE_LABEL: Record<ConsentType, string> = {
    DATA_PROCESSING: "Xử lý dữ liệu cá nhân",
    RETAIN_PROFILE: "Lưu giữ hồ sơ sinh viên",
    IP_TERMS: "Điều khoản sở hữu trí tuệ bài làm",
    SHARE_PREVIOUS_RESULTS: "Chia sẻ kết quả bài làm trước cho doanh nghiệp",
    AI_SCORE_VISIBLE: "Hiển thị điểm AI gợi ý cho doanh nghiệp",
};

const STUDENT_NOTIFICATION_TYPES: { type: NotificationType; label: string; description: string }[] = [
    {
        type: "APPLICATION_STATUS",
        label: "Trạng thái đơn ứng tuyển",
        description: "Khi đơn được duyệt vào vòng làm bài, có quyết định chọn hoặc thay đổi trạng thái.",
    },
    {
        type: "DEADLINE_REMINDER",
        label: "Nhắc hạn nộp bài",
        description: "Nhắc trước khi đến hạn nộp bài toán bạn đang tham gia.",
    },
    {
        type: "RESULT_PUBLISHED",
        label: "Công bố kết quả chấm bài",
        description: "Khi doanh nghiệp công bố điểm, nhận xét và bảng xếp hạng.",
    },
    {
        type: "INTERVIEW",
        label: "Lịch phỏng vấn",
        description: "Khi có đề xuất lịch mới, xác nhận hoặc thay đổi khung giờ phỏng vấn.",
    },
    {
        type: "APPEAL",
        label: "Phúc tra kết quả",
        description: "Khi doanh nghiệp hoặc nhà trường phản hồi yêu cầu phúc tra.",
    },
    {
        type: "STUDENT_VERIFICATION",
        label: "Xác minh sinh viên",
        description: "Khi nhà trường xác minh MSSV và thông tin học tập của bạn.",
    },
    {
        type: "SYSTEM",
        label: "Thông báo hệ thống",
        description: "Cập nhật chính sách, điều khoản và thông tin bảo trì quan trọng.",
    },
];

const DELETE_CONFIRM_PHRASE = "XOA DU LIEU";

export function StudentSettingsView({ data }: { data: StudentSettingsData }) {
    const router = useRouter();
    const toast = useToast();

    const [shareResults, setShareResults] = useState(data.privacy.shareResultsEnabled);
    const [aiVisible, setAiVisible] = useState(data.privacy.aiScoreVisible);
    const [savingPrivacy, setSavingPrivacy] = useState<"share" | "ai" | null>(null);

    const [prefs, setPrefs] = useState<Record<string, { inApp: boolean; email: boolean }>>(() => {
        const map: Record<string, { inApp: boolean; email: boolean }> = {};
        for (const item of STUDENT_NOTIFICATION_TYPES) {
            const existing = data.notificationPreferences.find((p) => p.type === item.type);
            map[item.type] = {
                inApp: existing ? existing.inApp : true,
                email: existing ? existing.email : true,
            };
        }
        return map;
    });
    const [savingPref, setSavingPref] = useState<string | null>(null);

    const [exporting, setExporting] = useState(false);

    const [deleteOpen, setDeleteOpen] = useState(false);
    const [deleteConfirmText, setDeleteConfirmText] = useState("");
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const [deleting, setDeleting] = useState(false);

    const handlePrivacyToggle = async (field: "shareResultsEnabled" | "aiScoreVisible", nextValue: boolean) => {
        const key = field === "shareResultsEnabled" ? "share" : "ai";
        setSavingPrivacy(key);
        if (field === "shareResultsEnabled") setShareResults(nextValue);
        else setAiVisible(nextValue);

        try {
            await apiFetch("/api/v1/student/settings", {
                method: "PATCH",
                body: { [field]: nextValue },
            });
            toast.success("Đã cập nhật cài đặt quyền riêng tư và ghi nhận đồng ý dữ liệu.");
            router.refresh();
        } catch (err) {
            // Khôi phục giá trị cũ khi lỗi
            if (field === "shareResultsEnabled") setShareResults(!nextValue);
            else setAiVisible(!nextValue);
            toast.error(describeError(err));
        } finally {
            setSavingPrivacy(null);
        }
    };

    const handleNotificationToggle = async (type: NotificationType, channel: "inApp" | "email", nextValue: boolean) => {
        const prev = prefs[type] ?? { inApp: true, email: true };
        const updated = { ...prev, [channel]: nextValue };
        setPrefs((cur) => ({ ...cur, [type]: updated }));
        setSavingPref(`${type}:${channel}`);
        try {
            await apiFetch("/api/v1/notifications/preferences", {
                method: "PUT",
                body: { type, inApp: updated.inApp, email: updated.email },
            });
            toast.success("Đã lưu tùy chọn thông báo.");
        } catch (err) {
            setPrefs((cur) => ({ ...cur, [type]: prev }));
            toast.error(describeError(err));
        } finally {
            setSavingPref(null);
        }
    };

    const handleExportData = async () => {
        setExporting(true);
        try {
            const exported = await apiFetch<Record<string, unknown>>("/api/v1/student/data", { method: "GET" });
            const blob = new Blob([JSON.stringify(exported, null, 2)], { type: "application/json;charset=utf-8" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `jobconnect-du-lieu-ca-nhan-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);
            toast.success("Đã tải xuống bản sao dữ liệu cá nhân (JSON).");
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setExporting(false);
        }
    };

    const handleDeleteData = async () => {
        if (deleteConfirmText.trim() !== DELETE_CONFIRM_PHRASE) {
            setDeleteError(`Vui lòng nhập chính xác "${DELETE_CONFIRM_PHRASE}" để xác nhận.`);
            return;
        }
        setDeleting(true);
        setDeleteError(null);
        try {
            await apiFetch("/api/v1/student/data", { method: "DELETE" });
            toast.success("Đã xóa dữ liệu cá nhân và đóng tài khoản.");
            setDeleteOpen(false);
            router.push("/");
            router.refresh();
        } catch (err) {
            setDeleteError(describeError(err));
        } finally {
            setDeleting(false);
        }
    };

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Cài đặt và quyền riêng tư"
                description="Kiểm soát việc chia sẻ kết quả, điểm AI gợi ý, tùy chọn thông báo và dữ liệu cá nhân của bạn."
            />

            {/* Khối 1: Quyền riêng tư & AI */}
            <div className="rounded-xl bg-primary px-6 py-2 shadow-xs ring-1 ring-secondary">
                <FormSection
                    title="Chia sẻ dữ liệu và điểm AI"
                    description="Mỗi thay đổi đều được ghi lại vào lịch sử đồng ý dữ liệu kèm phiên bản điều khoản hiện hành."
                >
                    <div className="flex flex-col gap-5">
                        <div className="flex flex-col gap-2 rounded-lg bg-secondary p-4">
                            <Toggle
                                size="md"
                                isSelected={shareResults}
                                isDisabled={savingPrivacy === "share"}
                                onChange={(v) => void handlePrivacyToggle("shareResultsEnabled", v)}
                                label="Chia sẻ kết quả bài làm trước cho doanh nghiệp"
                                hint="Khi bật, doanh nghiệp nơi bạn ứng tuyển có thể xem điểm trung bình và số bài làm đã được công bố trước đây để tăng độ tin cậy hồ sơ."
                            />
                        </div>

                        <div className="flex flex-col gap-2 rounded-lg bg-secondary p-4">
                            <Toggle
                                size="md"
                                isSelected={aiVisible}
                                isDisabled={savingPrivacy === "ai"}
                                onChange={(v) => void handlePrivacyToggle("aiScoreVisible", v)}
                                label="Hiển thị điểm AI gợi ý cho doanh nghiệp"
                                hint="Khi tắt, doanh nghiệp sẽ không thấy điểm % phù hợp và điểm tiềm năng do AI tính trên đơn của bạn. Điều này không ảnh hưởng đến quyền ứng tuyển hoặc quyền chấm bài."
                            />
                            <p className="text-xs text-tertiary">
                                Tác động: Điểm AI chỉ có vai trò tham khảo. Nếu bạn tắt, nhà tuyển dụng vẫn xem đầy đủ hồ sơ, kỹ năng, dự án và CV của bạn bình thường.
                            </p>
                        </div>
                    </div>
                </FormSection>

                {/* Khối 2: Tùy chọn thông báo */}
                <FormSection
                    title="Tùy chọn thông báo"
                    description="Chọn kênh nhận thông báo cho từng loại sự kiện trong quá trình tham gia bài toán."
                >
                    <ul className="divide-y divide-secondary">
                        {STUDENT_NOTIFICATION_TYPES.map((item) => {
                            const current = prefs[item.type] ?? { inApp: true, email: true };
                            return (
                                <li key={item.type} className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="flex min-w-0 flex-col gap-0.5">
                                        <span className="text-sm font-medium text-primary">{item.label}</span>
                                        <span className="text-xs text-tertiary">{item.description}</span>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-5">
                                        <Toggle
                                            size="sm"
                                            isSelected={current.inApp}
                                            isDisabled={savingPref === `${item.type}:inApp`}
                                            onChange={(v) => void handleNotificationToggle(item.type, "inApp", v)}
                                            label="Trong ứng dụng"
                                        />
                                        <Toggle
                                            size="sm"
                                            isSelected={current.email}
                                            isDisabled={savingPref === `${item.type}:email`}
                                            onChange={(v) => void handleNotificationToggle(item.type, "email", v)}
                                            label="Email"
                                        />
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </FormSection>

                {/* Khối 3: Lịch sử đồng ý dữ liệu */}
                <FormSection
                    title="Lịch sử đồng ý dữ liệu"
                    description="Lưu vết minh bạch các lần bạn cấp hoặc thu hồi quyền xử lý và chia sẻ dữ liệu."
                >
                    {data.consents.length === 0 ? (
                        <EmptyState
                            icon={ShieldTick}
                            title="Chưa có bản ghi đồng ý dữ liệu"
                            description="Mỗi khi bạn thay đổi tùy chọn chia sẻ hoặc xác nhận điều khoản ứng tuyển, lịch sử sẽ được ghi lại tại đây."
                            className="py-6"
                        />
                    ) : (
                        <div className="overflow-x-auto rounded-lg ring-1 ring-secondary">
                            <table className="w-full border-collapse text-left text-sm">
                                <thead className="border-b border-secondary bg-secondary text-xs font-medium text-tertiary">
                                    <tr>
                                        <th scope="col" className="px-4 py-2.5">Nội dung đồng ý</th>
                                        <th scope="col" className="px-4 py-2.5">Trạng thái</th>
                                        <th scope="col" className="px-4 py-2.5">Phiên bản</th>
                                        <th scope="col" className="px-4 py-2.5">Thời gian</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-secondary">
                                    {data.consents.map((c) => (
                                        <tr key={c.id}>
                                            <td className="px-4 py-3 font-medium text-primary">{CONSENT_TYPE_LABEL[c.type] ?? c.type}</td>
                                            <td className="px-4 py-3">
                                                {c.granted ? (
                                                    <BadgeWithIcon color="success" size="sm" iconLeading={CheckCircle}>
                                                        Đã đồng ý
                                                    </BadgeWithIcon>
                                                ) : (
                                                    <BadgeWithIcon color="gray" size="sm" iconLeading={XCircle}>
                                                        Đã thu hồi
                                                    </BadgeWithIcon>
                                                )}
                                            </td>
                                            <td className="px-4 py-3">
                                                <Badge color="gray" size="sm">{c.termsVersion}</Badge>
                                            </td>
                                            <td className="tabular px-4 py-3 text-tertiary">{formatDateTime(c.grantedAt)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </FormSection>

                {/* Khối 4: Tải và xóa dữ liệu cá nhân */}
                <FormSection
                    title="Dữ liệu cá nhân"
                    description="Bạn có quyền tải về toàn bộ dữ liệu hồ sơ, đơn ứng tuyển, kết quả hoặc yêu cầu xóa tài khoản."
                >
                    <div className="flex flex-col gap-4">
                        <div className="flex flex-col justify-between gap-3 rounded-lg bg-secondary p-4 sm:flex-row sm:items-center">
                            <div className="flex flex-col gap-0.5">
                                <p className="text-sm font-semibold text-primary">Tải bản sao dữ liệu cá nhân</p>
                                <p className="text-xs text-tertiary">
                                    Xuất toàn bộ hồ sơ, kỹ năng, dự án, CV, đơn ứng tuyển, lịch sử đồng ý và thông báo dưới định dạng JSON (không gồm mật khẩu/token).
                                </p>
                            </div>
                            <Button color="secondary" size="md" iconLeading={Download01} isLoading={exporting} onClick={handleExportData} className="shrink-0">
                                Tải dữ liệu (JSON)
                            </Button>
                        </div>

                        <div className="flex flex-col justify-between gap-3 rounded-lg bg-primary p-4 ring-1 ring-error_subtle sm:flex-row sm:items-center">
                            <div className="flex items-start gap-3">
                                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-fg-error-primary" aria-hidden="true" />
                                <div className="flex flex-col gap-0.5">
                                    <p className="text-sm font-semibold text-error-primary">Xóa dữ liệu cá nhân và tài khoản</p>
                                    <p className="text-xs text-tertiary">
                                        Hành động không thể hoàn tác. Tài khoản, hồ sơ sinh viên, CV, kỹ năng, dự án và thông tin cá nhân sẽ bị xóa hoặc ẩn danh vĩnh viễn.
                                    </p>
                                </div>
                            </div>
                            <Button
                                color="primary-destructive"
                                size="md"
                                iconLeading={Trash01}
                                onClick={() => {
                                    setDeleteConfirmText("");
                                    setDeleteError(null);
                                    setDeleteOpen(true);
                                }}
                                className="shrink-0"
                            >
                                Xóa dữ liệu cá nhân
                            </Button>
                        </div>
                    </div>
                </FormSection>
            </div>

            {/* Dialog xác nhận nghiêm túc có nhập chuỗi xác nhận */}
            <ModalOverlay isOpen={deleteOpen} onOpenChange={(open) => !deleting && setDeleteOpen(open)} isDismissable={!deleting}>
                <Modal className="sm:max-w-md">
                    <Dialog aria-label="Xác nhận xóa dữ liệu cá nhân">
                        <div className="flex w-full flex-col gap-5 p-6">
                            <div className="flex gap-4">
                                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-error-secondary text-fg-error-primary">
                                    <AlertTriangle className="size-5" aria-hidden="true" />
                                </span>
                                <div className="flex flex-col gap-1">
                                    <h2 className="text-md font-semibold text-primary">Xóa vĩnh viễn dữ liệu cá nhân?</h2>
                                    <p className="text-sm text-tertiary">
                                        Hành động này không thể quay lại. Tài khoản <strong className="font-semibold text-primary">{data.user.email}</strong> sẽ bị đăng xuất và xóa toàn bộ hồ sơ, CV và thông tin cá nhân.
                                    </p>
                                </div>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Input
                                    label={`Nhập "${DELETE_CONFIRM_PHRASE}" để xác nhận`}
                                    value={deleteConfirmText}
                                    onChange={(v) => {
                                        setDeleteConfirmText(v);
                                        if (deleteError) setDeleteError(null);
                                    }}
                                    isInvalid={Boolean(deleteError)}
                                    placeholder={DELETE_CONFIRM_PHRASE}
                                />
                                <FieldError message={deleteError} />
                            </div>

                            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                                <Button color="secondary" size="md" isDisabled={deleting} onClick={() => setDeleteOpen(false)}>
                                    Hủy
                                </Button>
                                <Button
                                    color="primary-destructive"
                                    size="md"
                                    iconLeading={AlertTriangle}
                                    isLoading={deleting}
                                    isDisabled={deleteConfirmText.trim() !== DELETE_CONFIRM_PHRASE}
                                    onClick={handleDeleteData}
                                >
                                    Xác nhận xóa vĩnh viễn
                                </Button>
                            </div>
                        </div>
                    </Dialog>
                </Modal>
            </ModalOverlay>
        </div>
    );
}
