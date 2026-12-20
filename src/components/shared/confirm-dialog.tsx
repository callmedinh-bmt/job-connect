"use client";

import { useState, type ReactNode } from "react";
import { AlertTriangle, HelpCircle } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Dialog, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { describeError } from "@/components/shared/use-api";

export interface ConfirmDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    /** Nêu rõ hậu quả của hành động. */
    description: ReactNode;
    confirmLabel: string;
    cancelLabel?: string;
    /** Hành động xóa/không hoàn tác: nút đỏ kèm biểu tượng. */
    destructive?: boolean;
    onConfirm: () => Promise<void> | void;
}

export function ConfirmDialog({ isOpen, onOpenChange, title, description, confirmLabel, cancelLabel = "Hủy", destructive, onConfirm }: ConfirmDialogProps) {
    const [isLoading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleConfirm = async () => {
        if (isLoading) return;
        setLoading(true);
        setError(null);
        try {
            await onConfirm();
            onOpenChange(false);
        } catch (e) {
            setError(describeError(e));
        } finally {
            setLoading(false);
        }
    };

    const Icon = destructive ? AlertTriangle : HelpCircle;

    return (
        <ModalOverlay isOpen={isOpen} onOpenChange={(open) => !isLoading && onOpenChange(open)} isDismissable={!isLoading}>
            <Modal className="sm:max-w-md">
                <Dialog aria-label={title}>
                    <div className="flex w-full flex-col gap-5 p-6">
                        <div className="flex gap-4">
                            <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${destructive ? "bg-error-secondary text-fg-error-primary" : "bg-brand-secondary text-fg-brand-primary"}`}>
                                <Icon className="size-5" aria-hidden="true" />
                            </span>
                            <div className="flex flex-col gap-1">
                                <h2 className="text-md font-semibold text-primary">{title}</h2>
                                <div className="text-sm text-tertiary">{description}</div>
                                {error && <p role="alert" className="mt-2 text-sm text-error-primary">{error}</p>}
                            </div>
                        </div>
                        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                            <Button color="secondary" size="md" isDisabled={isLoading} onClick={() => onOpenChange(false)}>
                                {cancelLabel}
                            </Button>
                            <Button color={destructive ? "primary-destructive" : "primary"} size="md" iconLeading={destructive ? AlertTriangle : undefined} isLoading={isLoading} onClick={handleConfirm}>
                                {confirmLabel}
                            </Button>
                        </div>
                    </div>
                </Dialog>
            </Modal>
        </ModalOverlay>
    );
}
