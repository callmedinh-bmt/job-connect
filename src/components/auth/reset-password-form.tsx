"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle, Lock01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { mapAuthError } from "@/components/auth/auth-utils";
import { FieldError } from "@/components/shared/field-error";
import { authClient } from "@/lib/auth-client";

export interface ResetPasswordFormProps {
    token?: string | null;
    errorCode?: string | null;
}

export function ResetPasswordForm({ token, errorCode }: ResetPasswordFormProps) {
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [fieldErrors, setFieldErrors] = useState<{ newPassword?: string; confirmPassword?: string }>({});
    const [formError, setFormError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [done, setDone] = useState(false);

    if (!token || errorCode) {
        return (
            <div className="flex flex-col items-start gap-5">
                <span className="flex size-12 items-center justify-center rounded-full bg-error-secondary text-fg-error-primary">
                    <AlertCircle className="size-6" aria-hidden="true" />
                </span>
                <div className="flex flex-col gap-1.5">
                    <h1 className="text-display-xs font-semibold text-primary">Liên kết không hợp lệ hoặc đã hết hạn</h1>
                    <p className="text-sm text-tertiary">
                        Liên kết đặt lại mật khẩu chỉ có hiệu lực trong 1 giờ và dùng được một lần. Hãy yêu cầu liên kết mới.
                    </p>
                </div>
                <Button href="/forgot-password" size="md">
                    Yêu cầu liên kết mới
                </Button>
            </div>
        );
    }

    if (done) {
        return (
            <div className="flex flex-col items-start gap-5">
                <span className="flex size-12 items-center justify-center rounded-full bg-success-secondary text-fg-success-primary">
                    <CheckCircle className="size-6" aria-hidden="true" />
                </span>
                <div className="flex flex-col gap-1.5">
                    <h1 className="text-display-xs font-semibold text-primary">Đặt lại mật khẩu thành công</h1>
                    <p className="text-sm text-tertiary">Mật khẩu mới đã được cập nhật. Bạn có thể đăng nhập ngay bây giờ.</p>
                </div>
                <Button href="/login" size="lg" className="w-full sm:w-auto">
                    Đăng nhập
                </Button>
            </div>
        );
    }

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (isSubmitting) return;

        const errs: { newPassword?: string; confirmPassword?: string } = {};
        if (newPassword.length < 8) errs.newPassword = "Mật khẩu cần ít nhất 8 ký tự.";
        if (confirmPassword !== newPassword) errs.confirmPassword = "Mật khẩu xác nhận chưa khớp.";

        if (Object.keys(errs).length > 0) {
            setFieldErrors(errs);
            return;
        }

        setFieldErrors({});
        setFormError(null);
        setIsSubmitting(true);

        try {
            const res = await authClient.resetPassword({
                newPassword,
                token: token!,
            });
            if (res.error) {
                setFormError(mapAuthError(res.error));
                setIsSubmitting(false);
                return;
            }
            setDone(true);
        } catch {
            setFormError("Không kết nối được máy chủ. Vui lòng thử lại.");
            setIsSubmitting(false);
        }
    }

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-1.5">
                <h1 className="text-display-xs font-semibold text-primary sm:text-display-sm">Đặt lại mật khẩu</h1>
                <p className="text-sm text-tertiary">Nhập mật khẩu mới có ít nhất 8 ký tự cho tài khoản của bạn.</p>
            </div>

            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                    <Input
                        label="Mật khẩu mới"
                        type="password"
                        name="newPassword"
                        autoComplete="new-password"
                        placeholder="Ít nhất 8 ký tự"
                        icon={Lock01}
                        value={newPassword}
                        onChange={(v) => {
                            setNewPassword(v);
                            if (fieldErrors.newPassword) setFieldErrors((cur) => ({ ...cur, newPassword: undefined }));
                        }}
                        isRequired
                        isInvalid={Boolean(fieldErrors.newPassword)}
                        isDisabled={isSubmitting}
                    />
                    <FieldError id="reset-password-error" message={fieldErrors.newPassword} />
                </div>

                <div className="flex flex-col gap-1">
                    <Input
                        label="Xác nhận mật khẩu mới"
                        type="password"
                        name="confirmPassword"
                        autoComplete="new-password"
                        placeholder="Nhập lại mật khẩu mới"
                        icon={Lock01}
                        value={confirmPassword}
                        onChange={(v) => {
                            setConfirmPassword(v);
                            if (fieldErrors.confirmPassword) setFieldErrors((cur) => ({ ...cur, confirmPassword: undefined }));
                        }}
                        isRequired
                        isInvalid={Boolean(fieldErrors.confirmPassword)}
                        isDisabled={isSubmitting}
                    />
                    <FieldError id="reset-confirm-error" message={fieldErrors.confirmPassword} />
                </div>

                <FieldError id="reset-form-error" message={formError} />

                <Button type="submit" size="lg" className="w-full" isLoading={isSubmitting} showTextWhileLoading>
                    {isSubmitting ? "Đang cập nhật..." : "Cập nhật mật khẩu"}
                </Button>
            </form>

            <p className="text-center text-sm text-tertiary">
                <Link
                    href="/login"
                    className="font-semibold text-brand-secondary outline-brand transition duration-100 ease-linear hover:text-brand-secondary_hover focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                    Quay lại đăng nhập
                </Link>
            </p>
        </div>
    );
}
