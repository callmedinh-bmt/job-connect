"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock01, Mail01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { mapAuthError, roleHome, safeNextPath } from "@/components/auth/auth-utils";
import { FieldError } from "@/components/shared/field-error";
import { authClient, signIn } from "@/lib/auth-client";

export interface LoginFormProps {
    next?: string | null;
}

export function LoginForm({ next }: LoginFormProps) {
    const router = useRouter();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
    const [formError, setFormError] = useState<string | null>(null);
    const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (isSubmitting) return;

        const trimmedEmail = email.trim();
        const nextErrors: { email?: string; password?: string } = {};
        if (!trimmedEmail) nextErrors.email = "Vui lòng nhập email.";
        if (!password) nextErrors.password = "Vui lòng nhập mật khẩu.";

        if (Object.keys(nextErrors).length > 0) {
            setFieldErrors(nextErrors);
            return;
        }

        setFieldErrors({});
        setFormError(null);
        setUnverifiedEmail(null);
        setIsSubmitting(true);

        try {
            const res = await signIn.email({
                email: trimmedEmail,
                password,
            });

            if (res.error) {
                const msg = mapAuthError(res.error);
                setFormError(msg);
                if (res.error.code === "EMAIL_NOT_VERIFIED" || res.error.message?.toLowerCase().includes("email not verified")) {
                    setUnverifiedEmail(trimmedEmail);
                }
                setIsSubmitting(false);
                return;
            }

            const safeNext = safeNextPath(next);
            if (safeNext) {
                router.push(safeNext);
                router.refresh();
                return;
            }

            const userRole = (res.data?.user as { role?: string } | undefined)?.role;
            if (userRole) {
                router.push(roleHome(userRole));
                router.refresh();
                return;
            }

            const sessionRes = await authClient.getSession();
            const sessionRole = (sessionRes.data?.user as { role?: string } | undefined)?.role;
            router.push(roleHome(sessionRole));
            router.refresh();
        } catch {
            setFormError("Không kết nối được máy chủ. Vui lòng thử lại.");
            setIsSubmitting(false);
        }
    }

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-1.5">
                <h1 className="text-display-xs font-semibold text-primary sm:text-display-sm">Đăng nhập</h1>
                <p className="text-sm text-tertiary">Chào mừng trở lại. Nhập thông tin tài khoản để tiếp tục.</p>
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
                            if (fieldErrors.email) setFieldErrors((cur) => ({ ...cur, email: undefined }));
                        }}
                        isRequired
                        isInvalid={Boolean(fieldErrors.email)}
                        isDisabled={isSubmitting}
                    />
                    <FieldError id="login-email-error" message={fieldErrors.email} />
                </div>

                <div className="flex flex-col gap-1">
                    <Input
                        label="Mật khẩu"
                        type="password"
                        name="password"
                        autoComplete="current-password"
                        placeholder="Nhập mật khẩu"
                        icon={Lock01}
                        value={password}
                        onChange={(v) => {
                            setPassword(v);
                            if (fieldErrors.password) setFieldErrors((cur) => ({ ...cur, password: undefined }));
                        }}
                        isRequired
                        isInvalid={Boolean(fieldErrors.password)}
                        isDisabled={isSubmitting}
                    />
                    <FieldError id="login-password-error" message={fieldErrors.password} />
                </div>

                <div className="flex items-center justify-end">
                    <Link
                        href="/forgot-password"
                        className="text-sm font-semibold text-brand-secondary outline-brand transition duration-100 ease-linear hover:text-brand-secondary_hover focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                        Quên mật khẩu?
                    </Link>
                </div>

                <FieldError id="login-form-error" message={formError} />

                {unverifiedEmail && (
                    <div className="rounded-lg bg-secondary p-3 text-sm text-secondary ring-1 ring-secondary">
                        Chưa nhận được email xác minh?{" "}
                        <Link
                            href={`/verify-email?email=${encodeURIComponent(unverifiedEmail)}`}
                            className="font-semibold text-brand-secondary underline-offset-2 hover:underline"
                        >
                            Gửi lại liên kết xác minh
                        </Link>
                    </div>
                )}

                <Button type="submit" size="lg" className="w-full" isLoading={isSubmitting} showTextWhileLoading>
                    {isSubmitting ? "Đang đăng nhập..." : "Đăng nhập"}
                </Button>
            </form>

            <p className="text-center text-sm text-tertiary">
                Chưa có tài khoản?{" "}
                <Link
                    href="/register"
                    className="font-semibold text-brand-secondary outline-brand transition duration-100 ease-linear hover:text-brand-secondary_hover focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                    Đăng ký ngay
                </Link>
            </p>
        </div>
    );
}
