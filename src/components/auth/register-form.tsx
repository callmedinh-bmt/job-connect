"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Building07, CheckCircle, Lock01, Mail01, User01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { RadioButton, RadioGroup } from "@/components/base/radio-buttons/radio-buttons";
import { FieldError } from "@/components/shared/field-error";
import { ApiError, useApiMutation } from "@/components/shared/use-api";

type RegisterRole = "STUDENT" | "COMPANY";

interface RegisterPayload {
    name: string;
    email: string;
    password: string;
    role: RegisterRole;
    companyName?: string;
}

export function RegisterForm() {
    const [role, setRole] = useState<RegisterRole>("STUDENT");
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [companyName, setCompanyName] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
    const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);

    const mutation = useApiMutation<RegisterPayload>("/api/v1/auth/register", "POST");

    const mergedErrors: Record<string, string> = { ...mutation.fieldErrors, ...localErrors };

    function clearFieldError(field: string) {
        if (localErrors[field]) {
            setLocalErrors((cur) => {
                const next = { ...cur };
                delete next[field];
                return next;
            });
        }
    }

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (mutation.isLoading) return;

        const trimmedName = name.trim();
        const trimmedEmail = email.trim();
        const trimmedCompany = companyName.trim();
        const errs: Record<string, string> = {};

        if (!trimmedName) errs.name = "Vui lòng nhập họ và tên.";
        if (!trimmedEmail) errs.email = "Vui lòng nhập email.";
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) errs.email = "Email không đúng định dạng.";
        if (role === "COMPANY" && !trimmedCompany) errs.companyName = "Vui lòng nhập tên doanh nghiệp.";
        if (password.length < 8) errs.password = "Mật khẩu cần ít nhất 8 ký tự.";
        if (confirmPassword !== password) errs.confirmPassword = "Mật khẩu xác nhận chưa khớp.";

        if (Object.keys(errs).length > 0) {
            setLocalErrors(errs);
            return;
        }

        setLocalErrors({});
        try {
            const payload: RegisterPayload = {
                name: trimmedName,
                email: trimmedEmail,
                password,
                role,
                ...(role === "COMPANY" ? { companyName: trimmedCompany } : {}),
            };
            await mutation.run(payload);
            setRegisteredEmail(trimmedEmail);
        } catch (err) {
            if (err instanceof ApiError && err.status === 429) {
                setLocalErrors({ _form: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút." });
            }
        }
    }

    if (registeredEmail) {
        return (
            <div className="flex flex-col items-start gap-5">
                <span className="flex size-12 items-center justify-center rounded-full bg-success-secondary text-fg-success-primary">
                    <CheckCircle className="size-6" aria-hidden="true" />
                </span>
                <div className="flex flex-col gap-1.5">
                    <h1 className="text-display-xs font-semibold text-primary">Kiểm tra email của bạn</h1>
                    <p className="text-sm text-tertiary">
                        Chúng tôi đã gửi liên kết xác minh tới{" "}
                        <span className="font-semibold text-primary">{registeredEmail}</span>. Hãy mở email và nhấn vào
                        liên kết để kích hoạt tài khoản.
                    </p>
                </div>
                <div className="flex w-full flex-col gap-3 sm:flex-row">
                    <Button href="/login" size="md" className="w-full sm:w-auto">
                        Đến trang đăng nhập
                    </Button>
                    <Button
                        href={`/verify-email?email=${encodeURIComponent(registeredEmail)}`}
                        color="secondary"
                        size="md"
                        className="w-full sm:w-auto"
                    >
                        Gửi lại email xác minh
                    </Button>
                </div>
            </div>
        );
    }

    const generalError = localErrors._form || (mutation.error && Object.keys(mutation.fieldErrors).length === 0 ? mutation.error.message : null);

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-1.5">
                <h1 className="text-display-xs font-semibold text-primary sm:text-display-sm">Tạo tài khoản</h1>
                <p className="text-sm text-tertiary">Chọn vai trò phù hợp để bắt đầu tham gia JobConnect.</p>
            </div>

            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
                <RadioGroup
                    aria-label="Vai trò tài khoản"
                    value={role}
                    onChange={(v) => {
                        setRole(v as RegisterRole);
                        clearFieldError("companyName");
                    }}
                    isDisabled={mutation.isLoading}
                    className="grid grid-cols-2 gap-3"
                >
                    <RadioButton
                        value="STUDENT"
                        label="Sinh viên"
                        hint="Ứng tuyển bài toán"
                        className="rounded-xl p-3 ring-1 ring-secondary transition has-[[data-selected]]:bg-brand-primary_alt has-[[data-selected]]:ring-brand"
                    />
                    <RadioButton
                        value="COMPANY"
                        label="Doanh nghiệp"
                        hint="Đăng bài toán tuyển dụng"
                        className="rounded-xl p-3 ring-1 ring-secondary transition has-[[data-selected]]:bg-brand-primary_alt has-[[data-selected]]:ring-brand"
                    />
                </RadioGroup>

                <div className="flex flex-col gap-1">
                    <Input
                        label="Họ và tên"
                        type="text"
                        name="name"
                        autoComplete="name"
                        placeholder="Nguyễn Văn A"
                        icon={User01}
                        value={name}
                        onChange={(v) => {
                            setName(v);
                            clearFieldError("name");
                        }}
                        isRequired
                        isInvalid={Boolean(mergedErrors.name)}
                        isDisabled={mutation.isLoading}
                    />
                    <FieldError id="register-name-error" message={mergedErrors.name} />
                </div>

                {role === "COMPANY" && (
                    <div className="flex flex-col gap-1">
                        <Input
                            label="Tên doanh nghiệp"
                            type="text"
                            name="companyName"
                            autoComplete="organization"
                            placeholder="Công ty TNHH Công nghệ ABC"
                            icon={Building07}
                            value={companyName}
                            onChange={(v) => {
                                setCompanyName(v);
                                clearFieldError("companyName");
                            }}
                            isRequired
                            isInvalid={Boolean(mergedErrors.companyName)}
                            isDisabled={mutation.isLoading}
                        />
                        <FieldError id="register-company-error" message={mergedErrors.companyName} />
                    </div>
                )}

                <div className="flex flex-col gap-1">
                    <Input
                        label="Email"
                        type="email"
                        name="email"
                        autoComplete="email"
                        placeholder={role === "STUDENT" ? "mssv@stu.ptit.edu.vn" : "hr@congty.vn"}
                        icon={Mail01}
                        value={email}
                        onChange={(v) => {
                            setEmail(v);
                            clearFieldError("email");
                        }}
                        isRequired
                        isInvalid={Boolean(mergedErrors.email)}
                        isDisabled={mutation.isLoading}
                    />
                    <FieldError id="register-email-error" message={mergedErrors.email} />
                </div>

                <div className="flex flex-col gap-1">
                    <Input
                        label="Mật khẩu"
                        type="password"
                        name="password"
                        autoComplete="new-password"
                        placeholder="Ít nhất 8 ký tự"
                        icon={Lock01}
                        value={password}
                        onChange={(v) => {
                            setPassword(v);
                            clearFieldError("password");
                        }}
                        isRequired
                        isInvalid={Boolean(mergedErrors.password)}
                        isDisabled={mutation.isLoading}
                    />
                    <FieldError id="register-password-error" message={mergedErrors.password} />
                </div>

                <div className="flex flex-col gap-1">
                    <Input
                        label="Xác nhận mật khẩu"
                        type="password"
                        name="confirmPassword"
                        autoComplete="new-password"
                        placeholder="Nhập lại mật khẩu"
                        icon={Lock01}
                        value={confirmPassword}
                        onChange={(v) => {
                            setConfirmPassword(v);
                            clearFieldError("confirmPassword");
                        }}
                        isRequired
                        isInvalid={Boolean(mergedErrors.confirmPassword)}
                        isDisabled={mutation.isLoading}
                    />
                    <FieldError id="register-confirm-error" message={mergedErrors.confirmPassword} />
                </div>

                <FieldError id="register-form-error" message={generalError} />

                <Button type="submit" size="lg" className="w-full" isLoading={mutation.isLoading} showTextWhileLoading>
                    {mutation.isLoading ? "Đang tạo tài khoản..." : "Đăng ký"}
                </Button>
            </form>

            <p className="text-center text-sm text-tertiary">
                Đã có tài khoản?{" "}
                <Link
                    href="/login"
                    className="font-semibold text-brand-secondary outline-brand transition duration-100 ease-linear hover:text-brand-secondary_hover focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                    Đăng nhập
                </Link>
            </p>
        </div>
    );
}
