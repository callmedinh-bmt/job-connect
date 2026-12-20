"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle, Mail01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { mapAuthError } from "@/components/auth/auth-utils";
import { FieldError } from "@/components/shared/field-error";
import { useToast } from "@/components/shared/toast";
import { authClient } from "@/lib/auth-client";

export interface VerifyEmailViewProps {
    token?: string | null;
    email?: string | null;
    errorCode?: string | null;
}

export function VerifyEmailView({ token, email: initialEmail, errorCode }: VerifyEmailViewProps) {
    const toast = useToast();
    const [status, setStatus] = useState<"verifying" | "verified" | "error" | "idle">(
        token ? "verifying" : errorCode ? "error" : "idle",
    );
    const [errorMessage, setErrorMessage] = useState<string | null>(
        errorCode ? mapAuthError({ code: errorCode }) : null,
    );
    const [email, setEmail] = useState(initialEmail ?? "");
    const [emailError, setEmailError] = useState<string | null>(null);
    const [isSending, setIsSending] = useState(false);
    const [sent, setSent] = useState(false);

    useEffect(() => {
        if (!token) return;
        let cancelled = false;

        async function runVerify() {
            try {
                const res = await authClient.verifyEmail({ query: { token: token! } });
                if (cancelled) return;
                if (res.error) {
                    setStatus("error");
                    setErrorMessage(mapAuthError(res.error));
                } else {
                    setStatus("verified");
                }
            } catch {
                if (!cancelled) {
                    setStatus("error");
                    setErrorMessage("Không thể xác minh email lúc này. Vui lòng thử lại.");
                }
            }
        }

        void runVerify();
        return () => {
            cancelled = true;
        };
    }, [token]);

    async function handleResend(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (isSending) return;
        const trimmed = email.trim();
        if (!trimmed) {
            setEmailError("Vui lòng nhập email đã đăng ký.");
            return;
        }
        setEmailError(null);
        setIsSending(true);
        try {
            const res = await authClient.sendVerificationEmail({
                email: trimmed,
                callbackURL: "/verify-email",
            });
            if (res.error) {
                setEmailError(mapAuthError(res.error));
            } else {
                setSent(true);
                toast.success("Đã gửi lại liên kết xác minh.");
            }
        } catch {
            setEmailError("Không kết nối được máy chủ. Vui lòng thử lại.");
        } finally {
            setIsSending(false);
        }
    }

    if (status === "verifying") {
        return (
            <div role="status" aria-live="polite" className="flex flex-col gap-3">
                <h1 className="text-display-xs font-semibold text-primary">Đang xác minh email...</h1>
                <p className="text-sm text-tertiary">Vui lòng chờ trong giây lát.</p>
            </div>
        );
    }

    if (status === "verified") {
        return (
            <div className="flex flex-col items-start gap-5">
                <span className="flex size-12 items-center justify-center rounded-full bg-success-secondary text-fg-success-primary">
                    <CheckCircle className="size-6" aria-hidden="true" />
                </span>
                <div className="flex flex-col gap-1.5">
                    <h1 className="text-display-xs font-semibold text-primary">Xác minh email thành công</h1>
                    <p className="text-sm text-tertiary">Tài khoản của bạn đã sẵn sàng. Bạn có thể đăng nhập ngay bây giờ.</p>
                </div>
                <Button href="/login" size="lg" className="w-full sm:w-auto">
                    Đăng nhập
                </Button>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-col items-start gap-3">
                {status === "error" ? (
                    <span className="flex size-12 items-center justify-center rounded-full bg-error-secondary text-fg-error-primary">
                        <AlertCircle className="size-6" aria-hidden="true" />
                    </span>
                ) : (
                    <span className="flex size-12 items-center justify-center rounded-full bg-brand-secondary text-fg-brand-primary">
                        <Mail01 className="size-6" aria-hidden="true" />
                    </span>
                )}
                <div className="flex flex-col gap-1.5">
                    <h1 className="text-display-xs font-semibold text-primary">
                        {status === "error" ? "Liên kết xác minh không hợp lệ" : "Xác minh email"}
                    </h1>
                    <p className="text-sm text-tertiary">
                        {status === "error"
                            ? errorMessage
                            : initialEmail
                              ? `Kiểm tra hộp thư ${initialEmail} và nhấn vào liên kết xác minh. Nếu chưa nhận được, hãy gửi lại bên dưới.`
                              : "Nhập email đã đăng ký để nhận lại liên kết xác minh tài khoản."}
                    </p>
                </div>
            </div>

            <form onSubmit={handleResend} noValidate className="flex flex-col gap-4">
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
                            if (emailError) setEmailError(null);
                        }}
                        isRequired
                        isInvalid={Boolean(emailError)}
                        isDisabled={isSending}
                    />
                    <FieldError id="verify-email-error" message={emailError} />
                </div>

                {sent && (
                    <p role="status" className="text-sm text-success-primary">
                        Liên kết xác minh mới đã được gửi. Hãy kiểm tra cả thư mục spam.
                    </p>
                )}

                <Button type="submit" size="lg" className="w-full" isLoading={isSending} showTextWhileLoading>
                    {isSending ? "Đang gửi..." : "Gửi lại email xác minh"}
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
