"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { CheckCircle, Mail01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { mapAuthError } from "@/components/auth/auth-utils";
import { FieldError } from "@/components/shared/field-error";
import { authClient } from "@/lib/auth-client";

export function ForgotPasswordForm() {
    const [email, setEmail] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (isSubmitting) return;

        const trimmed = email.trim();
        if (!trimmed) {
            setError("Vui lòng nhập email của bạn.");
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
            setError("Email không đúng định dạng.");
            return;
        }

        setError(null);
        setIsSubmitting(true);
        try {
            const res = await authClient.requestPasswordReset({
                email: trimmed,
                redirectTo: "/reset-password",
            });
            if (res.error) {
                setError(mapAuthError(res.error));
                setIsSubmitting(false);
                return;
            }
            setSubmitted(true);
        } catch {
            setError("Không kết nối được máy chủ. Vui lòng thử lại.");
            setIsSubmitting(false);
        }
    }

    if (submitted) {
        return (
            <div className="flex flex-col items-start gap-5">
                <span className="flex size-12 items-center justify-center rounded-full bg-success-secondary text-fg-success-primary">
                    <CheckCircle className="size-6" aria-hidden="true" />
                </span>
                <div className="flex flex-col gap-1.5">
                    <h1 className="text-display-xs font-semibold text-primary">Kiểm tra email của bạn</h1>
                    <p className="text-sm text-tertiary">
                        Nếu tài khoản với email <span className="font-semibold text-primary">{email.trim()}</span> tồn tại,
                        chúng tôi đã gửi liên kết đặt lại mật khẩu có hiệu lực trong 1 giờ.
                    </p>
                </div>
                <Button href="/login" color="secondary" size="md">
                    Quay lại đăng nhập
                </Button>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-1.5">
                <h1 className="text-display-xs font-semibold text-primary sm:text-display-sm">Quên mật khẩu</h1>
                <p className="text-sm text-tertiary">Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu.</p>
            </div>

            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                    <Input
                        label="Email"
                        type="email"
                        name="email"
                        autoComplete="email"
                        placeholder="ten@ptit.edu.vn"
                        icon={Mail01}
                        value={email}
                        onChange={(v) => {
                            setEmail(v);
                            if (error) setError(null);
                        }}
                        isRequired
                        isInvalid={Boolean(error)}
                        isDisabled={isSubmitting}
                    />
                    <FieldError id="forgot-email-error" message={error} />
                </div>

                <Button type="submit" size="lg" className="w-full" isLoading={isSubmitting} showTextWhileLoading>
                    {isSubmitting ? "Đang gửi liên kết..." : "Gửi liên kết đặt lại"}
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
