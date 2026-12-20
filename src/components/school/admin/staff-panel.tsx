"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, Copy01, Lock01, LockUnlocked01, Plus, UserPlus01 } from "@untitledui/icons";
import { BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { TextArea } from "@/components/base/textarea/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CursorPagination } from "@/components/shared/cursor-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError } from "@/components/shared/field-error";
import { FilterBar } from "@/components/shared/filter-bar";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError, useApiMutation } from "@/components/shared/use-api";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import { SimpleTable, type SimpleColumn } from "@/components/school/monitoring/simple-table";

export interface StaffRow {
    id: string;
    name: string;
    email: string;
    status: "ACTIVE" | "LOCKED";
    lastLoginAt: string | null;
    createdAt: string;
}

interface CreatedStaff {
    name: string;
    email: string;
    temporaryPassword: string;
}

function CreateStaffForm({ onCreated }: { onCreated: (s: CreatedStaff) => void }) {
    const router = useRouter();
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [errors, setErrors] = useState<Record<string, string>>({});
    const mutation = useApiMutation<{ name: string; email: string }, CreatedStaff>("/api/v1/school/staff");
    const toast = useToast();

    const submit = async () => {
        const local: Record<string, string> = {};
        if (name.trim().length < 2) local.name = "Họ tên tối thiểu 2 ký tự";
        if (!/^\S+@\S+\.\S+$/.test(email.trim())) local.email = "Email không hợp lệ";
        setErrors(local);
        if (Object.keys(local).length > 0) return;
        try {
            const res = await mutation.run({ name: name.trim(), email: email.trim() });
            if (res) {
                onCreated(res);
                setName("");
                setEmail("");
                router.refresh();
            }
        } catch (e) {
            toast.error(describeError(e));
        }
    };

    return (
        <form
            noValidate
            className="flex flex-col gap-4 rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary"
            onSubmit={(e) => {
                e.preventDefault();
                void submit();
            }}
        >
            <h3 className="text-md font-semibold text-primary">Thêm cán bộ</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                    <Input label="Họ tên" isRequired value={name} onChange={setName} placeholder="Nguyễn Văn A" isInvalid={Boolean(errors.name ?? mutation.fieldErrors.name)} />
                    <FieldError message={errors.name ?? mutation.fieldErrors.name} />
                </div>
                <div className="flex flex-col gap-1">
                    <Input label="Email" isRequired type="email" value={email} onChange={setEmail} placeholder="canbo@truong.edu.vn" isInvalid={Boolean(errors.email ?? mutation.fieldErrors.email)} />
                    <FieldError message={errors.email ?? mutation.fieldErrors.email} />
                </div>
            </div>
            <div>
                <Button type="submit" size="md" iconLeading={Plus} isLoading={mutation.isLoading}>Tạo tài khoản</Button>
            </div>
        </form>
    );
}

/** Mật khẩu tạm chỉ nằm trong bộ nhớ trang này; đóng thông báo là mất, không lấy lại được. */
function TemporaryPassword({ created, onDismiss }: { created: CreatedStaff; onDismiss: () => void }) {
    const toast = useToast();
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(created.temporaryPassword);
            toast.success("Đã sao chép mật khẩu tạm.");
        } catch {
            toast.error("Không sao chép được. Hãy bôi đen và chép thủ công.");
        }
    };
    return (
        <div role="status" className="flex flex-col gap-3 rounded-xl bg-success-primary p-4 ring-1 ring-secondary">
            <p className="flex items-center gap-2 text-sm font-semibold text-primary">
                <CheckCircle className="size-5 text-fg-success-primary" aria-hidden="true" />
                Đã tạo tài khoản cho {created.name} ({created.email})
            </p>
            <p className="text-sm text-secondary">Mật khẩu tạm chỉ hiện một lần. Hãy gửi cho người dùng ngay; họ nên đổi mật khẩu sau khi đăng nhập.</p>
            <div className="flex flex-wrap items-center gap-3">
                <code className="rounded-md bg-primary px-3 py-2 font-mono text-sm text-primary ring-1 ring-primary select-all">{created.temporaryPassword}</code>
                <Button color="secondary" size="sm" iconLeading={Copy01} onClick={copy}>Sao chép</Button>
                <Button color="tertiary" size="sm" onClick={onDismiss}>Đã lưu, đóng</Button>
            </div>
        </div>
    );
}

export function StaffPanel({ rows, nextCursor, currentUserId }: { rows: StaffRow[]; nextCursor: string | null; currentUserId: string }) {
    const router = useRouter();
    const toast = useToast();
    const [created, setCreated] = useState<CreatedStaff | null>(null);
    const [target, setTarget] = useState<{ row: StaffRow; action: "lock" | "unlock" } | null>(null);
    const [reason, setReason] = useState("");

    const confirm = async () => {
        if (!target) return;
        await apiFetch(`/api/v1/school/staff/${target.row.id}/${target.action}`, { method: "POST", body: { reason: reason.trim() || undefined } });
        toast.success(target.action === "lock" ? `Đã khóa tài khoản của ${target.row.name}.` : `Đã mở khóa tài khoản của ${target.row.name}.`);
        setTarget(null);
        setReason("");
        router.refresh();
    };

    const columns: SimpleColumn<StaffRow>[] = [
        {
            id: "user",
            label: "Cán bộ",
            cell: (r) => (
                <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-semibold text-primary">{r.name}</span>
                    <span className="text-xs font-normal text-tertiary">{r.email}</span>
                </div>
            ),
        },
        {
            id: "status",
            label: "Trạng thái",
            cell: (r) =>
                r.status === "ACTIVE" ? (
                    <BadgeWithIcon color="success" size="sm" iconLeading={CheckCircle}>Hoạt động</BadgeWithIcon>
                ) : (
                    <BadgeWithIcon color="error" size="sm" iconLeading={Lock01}>Đã khóa</BadgeWithIcon>
                ),
        },
        { id: "lastLogin", label: "Đăng nhập gần nhất", cell: (r) => <span className="tabular">{r.lastLoginAt ? formatDateTime(r.lastLoginAt) : "Chưa đăng nhập"}</span> },
        { id: "createdAt", label: "Ngày tạo", cell: (r) => <span className="tabular">{formatDateTime(r.createdAt)}</span> },
        {
            id: "actions",
            label: "Thao tác",
            alignRight: true,
            cell: (r) =>
                r.id === currentUserId ? (
                    <span className="text-sm text-tertiary">Tài khoản của bạn</span>
                ) : r.status === "LOCKED" ? (
                    <Button color="secondary" size="sm" iconLeading={LockUnlocked01} onClick={() => { setReason(""); setTarget({ row: r, action: "unlock" }); }}>Mở khóa</Button>
                ) : (
                    <Button color="secondary-destructive" size="sm" iconLeading={Lock01} onClick={() => { setReason(""); setTarget({ row: r, action: "lock" }); }}>Khóa</Button>
                ),
        },
    ];

    return (
        <div className="flex flex-col gap-4">
            {created && <TemporaryPassword created={created} onDismiss={() => setCreated(null)} />}
            <CreateStaffForm onCreated={setCreated} />
            <FilterBar
                fields={[
                    { type: "search", name: "q", label: "Tìm cán bộ", placeholder: "Họ tên hoặc email" },
                    { type: "select", name: "status", label: "Trạng thái", options: [{ label: "Hoạt động", value: "ACTIVE" }, { label: "Đã khóa", value: "LOCKED" }] },
                ]}
            />
            <SimpleTable
                caption="Tài khoản cán bộ nhà trường"
                columns={columns}
                rows={rows}
                summary={`Hiển thị ${formatNumber(rows.length)} tài khoản`}
                empty={<EmptyState icon={UserPlus01} title="Không tìm thấy cán bộ" description="Thử đổi từ khóa hoặc bộ lọc, hoặc thêm cán bộ mới bằng biểu mẫu phía trên." />}
            />
            {rows.length > 0 && <CursorPagination nextCursor={nextCursor} shown={rows.length} />}
            {target && (
                <ConfirmDialog
                    isOpen
                    onOpenChange={(open) => !open && setTarget(null)}
                    destructive={target.action === "lock"}
                    title={target.action === "lock" ? `Khóa tài khoản của ${target.row.name}?` : `Mở khóa tài khoản của ${target.row.name}?`}
                    description={
                        <div className="flex flex-col gap-3">
                            <p>{target.action === "lock" ? "Người này sẽ không đăng nhập được cho đến khi được mở khóa." : "Người này sẽ đăng nhập lại được ngay."}</p>
                            <TextArea label="Lý do (không bắt buộc)" rows={2} value={reason} onChange={setReason} />
                        </div>
                    }
                    confirmLabel={target.action === "lock" ? "Khóa tài khoản" : "Mở khóa"}
                    onConfirm={confirm}
                />
            )}
        </div>
    );
}
