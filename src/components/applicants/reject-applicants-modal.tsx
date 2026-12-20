"use client";

import { useState, type FormEvent } from "react";
import { AlertTriangle } from "@untitledui/icons";
import { Dialog, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { Button } from "@/components/base/buttons/button";
import { CloseButton } from "@/components/base/buttons/close-button";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter } from "@/components/shared/form-section";
import { useToast } from "@/components/shared/toast";
import { describeError, useApiMutation } from "@/components/shared/use-api";
import { isAiOnlyRejectReason } from "./types";

export interface RejectApplicantsModalProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    challengeId: string;
    applicationIds: string[];
    applicantLabel?: string;
    onSuccess: () => void;
}

const MIN_REASON_LEN = 10;
const MAX_REASON_LEN = 1000;

export function RejectApplicantsModal({
    isOpen,
    onOpenChange,
    challengeId,
    applicationIds,
    applicantLabel,
    onSuccess,
}: RejectApplicantsModalProps) {
    const toast = useToast();
    const [reason, setReason] = useState("");
    const [localError, setLocalError] = useState<string | null>(null);

    const rejectMutation = useApiMutation<{ applicationIds: string[]; reason: string }, { rejected: number }>(
        `/api/v1/applications/challenge/${challengeId}/reject`,
        "POST",
    );

    const handleClose = () => {
        if (rejectMutation.isLoading) return;
        setLocalError(null);
        onOpenChange(false);
    };

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        const trimmed = reason.trim();
        if (trimmed.length < MIN_REASON_LEN) {
            setLocalError(`Vui lòng nhập lý do cụ thể tối thiểu ${MIN_REASON_LEN} ký tự.`);
            return;
        }
        if (isAiOnlyRejectReason(trimmed)) {
            setLocalError(
                "Không được dùng 'điểm AI thấp' làm lý do loại duy nhất. Vui lòng nêu rõ lý do chuyên môn hoặc tiêu chí chưa đáp ứng.",
            );
            return;
        }
        setLocalError(null);
        try {
            const res = await rejectMutation.run({ applicationIds, reason: trimmed });
            toast.success(`Đã loại ${res?.rejected ?? applicationIds.length} hồ sơ và gửi thông báo tới ứng viên.`);
            setReason("");
            onOpenChange(false);
            onSuccess();
        } catch (err) {
            toast.error(describeError(err));
        }
    };

    const errorMessage = localError ?? rejectMutation.fieldErrors.reason ?? rejectMutation.error?.message;
    const targetText =
        applicantLabel ?? (applicationIds.length === 1 ? "1 ứng viên đã chọn" : `${applicationIds.length} ứng viên đã chọn`);

    return (
        <ModalOverlay isOpen={isOpen} onOpenChange={(open) => !open && handleClose()} isDismissable={!rejectMutation.isLoading}>
            <Modal className="max-w-lg">
                <Dialog aria-label="Loại hồ sơ ứng viên" className="p-6">
                    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
                        <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3">
                                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-error-secondary text-fg-error-primary">
                                    <AlertTriangle className="size-5" aria-hidden="true" />
                                </span>
                                <div className="flex flex-col gap-1">
                                    <h2 className="text-lg font-semibold text-primary">Loại hồ sơ ứng viên</h2>
                                    <p className="text-sm text-tertiary">
                                        Áp dụng cho <strong className="font-medium text-primary">{targetText}</strong>. Lý do sẽ được gửi tới sinh viên.
                                    </p>
                                </div>
                            </div>
                            <CloseButton label="Đóng" onPress={handleClose} />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between gap-2">
                                <label htmlFor="reject-reason-input" className="text-sm font-medium text-secondary">
                                    Lý do chuyên môn <span className="text-fg-error-primary">*</span>
                                </label>
                                <CharCounter value={reason} max={MAX_REASON_LEN} />
                            </div>
                            <textarea
                                id="reject-reason-input"
                                rows={4}
                                maxLength={MAX_REASON_LEN}
                                value={reason}
                                onChange={(e) => {
                                    setReason(e.target.value);
                                    if (localError) setLocalError(null);
                                }}
                                placeholder="Ví dụ: Hồ sơ chưa thể hiện kinh nghiệm với SQL và phân tích dữ liệu theo yêu cầu cốt lõi của bài toán."
                                className="w-full rounded-lg border border-primary bg-primary px-3.5 py-2.5 text-sm text-primary placeholder:text-placeholder focus:border-brand focus:outline-none"
                                aria-invalid={Boolean(errorMessage)}
                            />
                            <p className="text-xs text-tertiary">
                                Tối thiểu {MIN_REASON_LEN} ký tự. Điểm AI chỉ mang tính gợi ý — không được dùng &ldquo;điểm AI thấp&rdquo; làm lý do duy nhất.
                            </p>
                            <FieldError message={errorMessage} />
                        </div>

                        <div className="flex flex-wrap justify-end gap-3 border-t border-secondary pt-4">
                            <Button type="button" color="secondary" size="md" onClick={handleClose} isDisabled={rejectMutation.isLoading}>
                                Hủy
                            </Button>
                            <Button type="submit" color="primary-destructive" size="md" isLoading={rejectMutation.isLoading}>
                                Xác nhận loại hồ sơ
                            </Button>
                        </div>
                    </form>
                </Dialog>
            </Modal>
        </ModalOverlay>
    );
}
