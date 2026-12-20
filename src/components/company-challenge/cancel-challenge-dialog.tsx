"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "@untitledui/icons";
import { Dialog, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { Button } from "@/components/base/buttons/button";
import { TextArea } from "@/components/base/textarea/textarea";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter } from "@/components/shared/form-section";
import { useToast } from "@/components/shared/toast";
import { apiFetch, ApiError, describeError } from "@/components/shared/use-api";

export interface CancelChallengeDialogProps {
    challengeId: string;
    challengeTitle: string;
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    onCancelled?: () => void;
}

export function CancelChallengeDialog({
    challengeId,
    challengeTitle,
    isOpen,
    onOpenChange,
    onCancelled,
}: CancelChallengeDialogProps) {
    const router = useRouter();
    const toast = useToast();
    const [reason, setReason] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleClose = (open: boolean) => {
        if (submitting) return;
        if (!open) {
            setReason("");
            setError(null);
        }
        onOpenChange(open);
    };

    const handleSubmit = async () => {
        const trimmed = reason.trim();
        if (!trimmed) {
            setError("Vui lòng nhập lý do hủy bài toán.");
            return;
        }
        if (trimmed.length > 2000) {
            setError("Lý do hủy không được vượt quá 2000 ký tự.");
            return;
        }

        setSubmitting(true);
        setError(null);
        try {
            await apiFetch(`/api/v1/challenges/${challengeId}/cancel`, {
                method: "POST",
                body: { reason: trimmed },
            });
            toast.success("Đã hủy bài toán và thông báo tới các ứng viên liên quan.");
            setReason("");
            onOpenChange(false);
            onCancelled?.();
            router.refresh();
        } catch (err) {
            if (err instanceof ApiError && err.fields.reason) {
                setError(err.fields.reason);
            } else {
                setError(describeError(err));
            }
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <ModalOverlay isOpen={isOpen} onOpenChange={handleClose} isDismissable={!submitting}>
            <Modal className="sm:max-w-lg">
                <Dialog aria-label="Hủy bài toán">
                    <div className="flex w-full flex-col gap-5 p-6">
                        <div className="flex gap-4">
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-error-secondary text-fg-error-primary">
                                <AlertTriangle className="size-5" aria-hidden="true" />
                            </span>
                            <div className="flex min-w-0 flex-col gap-1">
                                <h2 className="text-md font-semibold text-primary">Hủy bài toán</h2>
                                <p className="text-sm text-tertiary">
                                    Bài toán <span className="font-medium text-primary">“{challengeTitle}”</span> sẽ chuyển sang trạng thái Đã hủy. Mọi đơn đang mở sẽ bị đóng và sinh viên sẽ nhận được thông báo kèm lý do bên dưới.
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <TextArea
                                label="Lý do hủy"
                                isRequired
                                rows={4}
                                value={reason}
                                onChange={(val) => {
                                    setReason(val);
                                    if (error) setError(null);
                                }}
                                isInvalid={Boolean(error)}
                                placeholder="Ví dụ: Doanh nghiệp điều chỉnh kế hoạch tuyển dụng quý này, sẽ mở lại vào đợt sau."
                            />
                            <div className="flex items-center justify-between gap-2">
                                <FieldError message={error} />
                                <CharCounter value={reason} max={2000} className="ml-auto" />
                            </div>
                        </div>

                        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                            <Button color="secondary" size="md" isDisabled={submitting} onClick={() => handleClose(false)}>
                                Giữ lại
                            </Button>
                            <Button
                                color="primary-destructive"
                                size="md"
                                iconLeading={AlertTriangle}
                                isLoading={submitting}
                                onClick={handleSubmit}
                            >
                                Xác nhận hủy bài toán
                            </Button>
                        </div>
                    </div>
                </Dialog>
            </Modal>
        </ModalOverlay>
    );
}
