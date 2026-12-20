"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Selection } from "react-aria-components";
import {
    AlertCircle,
    CheckCircle,
    CheckVerified02,
    GraduationHat01,
    Lock01,
    LockUnlocked01,
    Upload01,
} from "@untitledui/icons";
import { Table, TableCard } from "@/components/application/table/table";
import { Badge, BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { TextArea } from "@/components/base/textarea/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CursorPagination } from "@/components/shared/cursor-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { FilterBar, type FilterField } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import { StudentImportModal } from "./student-import-modal";

export interface StudentRowItem {
    id: string;
    userId: string;
    name: string;
    email: string;
    userStatus: "ACTIVE" | "LOCKED" | "PENDING_VERIFY";
    studentCode: string | null;
    facultyName: string | null;
    majorName: string | null;
    yearOfStudy: number | null;
    completeness: number;
    verifiedAt: string | null;
    createdAt: string;
}

export interface FacultyOption {
    id: string;
    name: string;
}

export interface MajorOption {
    id: string;
    facultyId: string;
    name: string;
}

export interface StudentsViewProps {
    items: StudentRowItem[];
    nextCursor: string | null;
    faculties: FacultyOption[];
    majors: MajorOption[];
    exportParams: Record<string, unknown>;
}

const USER_STATUS_META = {
    ACTIVE: { label: "Hoạt động", color: "success" as const, icon: CheckCircle },
    LOCKED: { label: "Đã khóa", color: "error" as const, icon: Lock01 },
    PENDING_VERIFY: { label: "Chờ kích hoạt", color: "warning" as const, icon: AlertCircle },
};

export function StudentsView({
    items,
    nextCursor,
    faculties,
    majors,
    exportParams,
}: StudentsViewProps) {
    const router = useRouter();
    const toast = useToast();

    const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
    const [importOpen, setImportOpen] = useState(false);
    const [bulkVerifyOpen, setBulkVerifyOpen] = useState(false);
    const [verifyingId, setVerifyingId] = useState<string | null>(null);
    const [lockTarget, setLockTarget] = useState<{
        userId: string;
        name: string;
        action: "lock" | "unlock";
    } | null>(null);
    const [lockReason, setLockReason] = useState("");

    const filterFields: FilterField[] = useMemo(
        () => [
            {
                type: "search",
                name: "q",
                label: "Tìm sinh viên",
                placeholder: "Họ tên, MSSV hoặc email...",
            },
            {
                type: "select",
                name: "facultyId",
                label: "Khoa",
                options: faculties.map((f) => ({ label: f.name, value: f.id })),
            },
            {
                type: "select",
                name: "majorId",
                label: "Ngành học",
                options: majors.map((m) => ({ label: m.name, value: m.id })),
            },
            {
                type: "select",
                name: "verified",
                label: "Xác minh MSSV",
                options: [
                    { label: "Đã xác minh", value: "true" },
                    { label: "Chưa xác minh", value: "false" },
                ],
            },
            {
                type: "select",
                name: "status",
                label: "Trạng thái tài khoản",
                options: [
                    { label: "Hoạt động", value: "ACTIVE" },
                    { label: "Đã khóa", value: "LOCKED" },
                    { label: "Chờ kích hoạt", value: "PENDING_VERIFY" },
                ],
            },
        ],
        [faculties, majors],
    );

    const allIds = useMemo(() => items.map((s) => s.id), [items]);
    const selectedIds = useMemo(() => allIds.filter((id) => selectedKeys.has(id)), [allIds, selectedKeys]);
    const unverifiedSelectedIds = useMemo(
        () => items.filter((s) => selectedKeys.has(s.id) && !s.verifiedAt).map((s) => s.id),
        [items, selectedKeys],
    );

    const onSelectionChange = (sel: Selection) => {
        setSelectedKeys(sel === "all" ? new Set(allIds) : new Set(Array.from(sel, String)));
    };

    const handleBulkVerify = async () => {
        if (selectedIds.length === 0) return;
        const res = await apiFetch<{ verified: number }>("/api/v1/school/students/verify", {
            method: "POST",
            body: { studentIds: selectedIds },
        });
        toast.success(`Đã xác minh ${formatNumber(res.verified)} hồ sơ sinh viên.`);
        setSelectedKeys(new Set());
        router.refresh();
    };

    const handleVerifySingle = async (studentId: string) => {
        setVerifyingId(studentId);
        try {
            await apiFetch(`/api/v1/school/students/${studentId}/verify`, { method: "POST" });
            toast.success("Đã xác minh hồ sơ sinh viên.");
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setVerifyingId(null);
        }
    };

    const handleConfirmLockToggle = async () => {
        if (!lockTarget) return;
        const endpoint =
            lockTarget.action === "lock"
                ? `/api/v1/school/users/${lockTarget.userId}/lock`
                : `/api/v1/school/users/${lockTarget.userId}/unlock`;
        await apiFetch(endpoint, {
            method: "POST",
            body: { reason: lockReason.trim() || undefined },
        });
        toast.success(
            lockTarget.action === "lock"
                ? `Đã khóa tài khoản của ${lockTarget.name}.`
                : `Đã mở khóa tài khoản của ${lockTarget.name}.`,
        );
        setLockTarget(null);
        setLockReason("");
        router.refresh();
    };

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Quản lý sinh viên"
                description="Tra cứu hồ sơ, xác minh MSSV hàng loạt, khóa hoặc mở khóa tài khoản và nhập danh sách sinh viên từ Excel."
                actions={
                    <>
                        <ExportButton kind="students" params={exportParams} />
                        <Button
                            color="primary"
                            size="md"
                            iconLeading={Upload01}
                            onClick={() => setImportOpen(true)}
                        >
                            Nhập từ Excel
                        </Button>
                    </>
                }
            />

            <FilterBar fields={filterFields} saveKey="school-students" />

            {items.length === 0 ? (
                <div className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
                    <EmptyState
                        icon={GraduationHat01}
                        title="Không tìm thấy sinh viên phù hợp"
                        description="Thử thay đổi từ khóa hoặc bộ lọc khoa, ngành, trạng thái xác minh."
                        action={
                            <Button
                                color="secondary"
                                size="sm"
                                iconLeading={Upload01}
                                onClick={() => setImportOpen(true)}
                            >
                                Nhập sinh viên từ Excel
                            </Button>
                        }
                    />
                </div>
            ) : (
                <TableCard.Root size="sm">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-secondary px-4 py-3">
                        <p className="tabular text-sm text-tertiary">
                            Hiển thị {formatNumber(items.length)} sinh viên
                        </p>
                    </div>

                    {selectedIds.length > 0 && (
                        <div
                            role="region"
                            aria-label="Hành động hàng loạt cho sinh viên"
                            className="flex flex-wrap items-center gap-3 border-b border-secondary bg-secondary px-4 py-3"
                        >
                            <p aria-live="polite" className="tabular text-sm font-medium text-primary">
                                Đã chọn {formatNumber(selectedIds.length)} sinh viên
                                {unverifiedSelectedIds.length > 0
                                    ? ` (${formatNumber(unverifiedSelectedIds.length)} chưa xác minh)`
                                    : ""}
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button
                                    color="primary"
                                    size="sm"
                                    iconLeading={CheckVerified02}
                                    onClick={() => setBulkVerifyOpen(true)}
                                >
                                    Xác minh hàng loạt
                                </Button>
                                <Button color="tertiary" size="sm" onClick={() => setSelectedKeys(new Set())}>
                                    Bỏ chọn
                                </Button>
                            </div>
                        </div>
                    )}

                    {/* Desktop table */}
                    <div className="hidden md:block">
                        <Table
                            aria-label="Danh sách sinh viên"
                            selectionMode="multiple"
                            selectionBehavior="toggle"
                            selectedKeys={selectedKeys}
                            onSelectionChange={onSelectionChange}
                        >
                            <Table.Header>
                                <Table.Head id="student" label="Sinh viên" isRowHeader />
                                <Table.Head id="code" label="MSSV" />
                                <Table.Head id="academic" label="Khoa / Ngành" />
                                <Table.Head id="verified" label="Xác minh" />
                                <Table.Head id="status" label="Tài khoản" />
                                <Table.Head id="completeness" label="Hồ sơ" />
                                <Table.Head id="actions" label="Thao tác" />
                            </Table.Header>
                            <Table.Body items={items}>
                                {(student) => {
                                    const statusMeta = USER_STATUS_META[student.userStatus] ?? {
                                        label: student.userStatus,
                                        color: "gray" as const,
                                        icon: AlertCircle,
                                    };
                                    return (
                                        <Table.Row id={student.id}>
                                            <Table.Cell>
                                                <div className="flex flex-col gap-0.5">
                                                    <span className="font-semibold text-primary">{student.name}</span>
                                                    <span className="text-xs text-tertiary">{student.email}</span>
                                                </div>
                                            </Table.Cell>
                                            <Table.Cell>
                                                <span className="tabular text-sm font-medium text-primary">
                                                    {student.studentCode || "—"}
                                                </span>
                                            </Table.Cell>
                                            <Table.Cell>
                                                <div className="flex flex-col gap-0.5">
                                                    <span className="text-sm text-primary">{student.facultyName || "—"}</span>
                                                    <span className="text-xs text-tertiary">
                                                        {student.majorName || "Chưa phân ngành"}
                                                        {student.yearOfStudy ? ` · Năm ${student.yearOfStudy}` : ""}
                                                    </span>
                                                </div>
                                            </Table.Cell>
                                            <Table.Cell>
                                                {student.verifiedAt ? (
                                                    <BadgeWithIcon color="success" size="sm" iconLeading={CheckVerified02}>
                                                        Đã xác minh
                                                    </BadgeWithIcon>
                                                ) : (
                                                    <BadgeWithIcon color="warning" size="sm" iconLeading={AlertCircle}>
                                                        Chưa xác minh
                                                    </BadgeWithIcon>
                                                )}
                                            </Table.Cell>
                                            <Table.Cell>
                                                <BadgeWithIcon color={statusMeta.color} size="sm" iconLeading={statusMeta.icon}>
                                                    {statusMeta.label}
                                                </BadgeWithIcon>
                                            </Table.Cell>
                                            <Table.Cell>
                                                <span className="tabular text-sm text-secondary">
                                                    {formatNumber(student.completeness)}%
                                                </span>
                                            </Table.Cell>
                                            <Table.Cell>
                                                <div className="flex items-center justify-end gap-2">
                                                    {!student.verifiedAt && (
                                                        <Button
                                                            color="secondary"
                                                            size="sm"
                                                            isLoading={verifyingId === student.id}
                                                            onClick={() => handleVerifySingle(student.id)}
                                                        >
                                                            Xác minh
                                                        </Button>
                                                    )}
                                                    {student.userStatus === "LOCKED" ? (
                                                        <Button
                                                            color="secondary"
                                                            size="sm"
                                                            iconLeading={LockUnlocked01}
                                                            onClick={() => {
                                                                setLockReason("");
                                                                setLockTarget({
                                                                    userId: student.userId,
                                                                    name: student.name,
                                                                    action: "unlock",
                                                                });
                                                            }}
                                                        >
                                                            Mở khóa
                                                        </Button>
                                                    ) : (
                                                        <Button
                                                            color="secondary-destructive"
                                                            size="sm"
                                                            iconLeading={Lock01}
                                                            onClick={() => {
                                                                setLockReason("");
                                                                setLockTarget({
                                                                    userId: student.userId,
                                                                    name: student.name,
                                                                    action: "lock",
                                                                });
                                                            }}
                                                        >
                                                            Khóa
                                                        </Button>
                                                    )}
                                                </div>
                                            </Table.Cell>
                                        </Table.Row>
                                    );
                                }}
                            </Table.Body>
                        </Table>
                    </div>

                    {/* Mobile cards */}
                    <ul aria-label="Danh sách sinh viên" className="flex flex-col divide-y divide-secondary md:hidden">
                        {items.map((student) => {
                            const statusMeta = USER_STATUS_META[student.userStatus] ?? {
                                label: student.userStatus,
                                color: "gray" as const,
                                icon: AlertCircle,
                            };
                            return (
                                <li key={student.id} className="flex flex-col gap-3 p-4">
                                    <div className="flex items-start gap-3">
                                        <Checkbox
                                            aria-label={`Chọn sinh viên ${student.name}`}
                                            isSelected={selectedKeys.has(student.id)}
                                            onChange={(checked: boolean) =>
                                                setSelectedKeys((cur) => {
                                                    const next = new Set(cur);
                                                    if (checked) next.add(student.id);
                                                    else next.delete(student.id);
                                                    return next;
                                                })
                                            }
                                        />
                                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                            <p className="text-sm font-semibold text-primary">{student.name}</p>
                                            <p className="truncate text-xs text-tertiary">{student.email}</p>
                                            <p className="tabular text-xs text-secondary">
                                                MSSV: {student.studentCode || "—"} · Hồ sơ {formatNumber(student.completeness)}%
                                            </p>
                                        </div>
                                    </div>
                                    <p className="text-xs text-secondary">
                                        {[student.facultyName, student.majorName].filter(Boolean).join(" / ") || "Chưa cập nhật khoa/ngành"}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-2">
                                        {student.verifiedAt ? (
                                            <BadgeWithIcon color="success" size="sm" iconLeading={CheckVerified02}>
                                                Đã xác minh
                                            </BadgeWithIcon>
                                        ) : (
                                            <BadgeWithIcon color="warning" size="sm" iconLeading={AlertCircle}>
                                                Chưa xác minh
                                            </BadgeWithIcon>
                                        )}
                                        <BadgeWithIcon color={statusMeta.color} size="sm" iconLeading={statusMeta.icon}>
                                            {statusMeta.label}
                                        </BadgeWithIcon>
                                        <Badge color="gray" size="sm">
                                            <span className="tabular">{formatDateTime(student.createdAt)}</span>
                                        </Badge>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 pt-1">
                                        {!student.verifiedAt && (
                                            <Button
                                                color="secondary"
                                                size="sm"
                                                isLoading={verifyingId === student.id}
                                                onClick={() => handleVerifySingle(student.id)}
                                            >
                                                Xác minh
                                            </Button>
                                        )}
                                        {student.userStatus === "LOCKED" ? (
                                            <Button
                                                color="secondary"
                                                size="sm"
                                                iconLeading={LockUnlocked01}
                                                onClick={() => {
                                                    setLockReason("");
                                                    setLockTarget({
                                                        userId: student.userId,
                                                        name: student.name,
                                                        action: "unlock",
                                                    });
                                                }}
                                            >
                                                Mở khóa
                                            </Button>
                                        ) : (
                                            <Button
                                                color="secondary-destructive"
                                                size="sm"
                                                iconLeading={Lock01}
                                                onClick={() => {
                                                    setLockReason("");
                                                    setLockTarget({
                                                        userId: student.userId,
                                                        name: student.name,
                                                        action: "lock",
                                                    });
                                                }}
                                            >
                                                Khóa tài khoản
                                            </Button>
                                        )}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </TableCard.Root>
            )}

            <CursorPagination nextCursor={nextCursor} shown={items.length} />

            {/* Modal nhập Excel */}
            <StudentImportModal isOpen={importOpen} onOpenChange={setImportOpen} />

            {/* Xác nhận xác minh hàng loạt */}
            <ConfirmDialog
                isOpen={bulkVerifyOpen}
                onOpenChange={setBulkVerifyOpen}
                title="Xác minh hàng loạt sinh viên"
                description={`Xác nhận xác minh MSSV cho ${formatNumber(selectedIds.length)} sinh viên đã chọn. Các sinh viên chưa xác minh sẽ nhận được thông báo ngay lập tức.`}
                confirmLabel="Xác minh ngay"
                onConfirm={handleBulkVerify}
            />

            {/* Xác nhận khóa / mở khóa tài khoản */}
            {lockTarget && (
                <ConfirmDialog
                    isOpen
                    onOpenChange={(open) => {
                        if (!open) {
                            setLockTarget(null);
                            setLockReason("");
                        }
                    }}
                    title={lockTarget.action === "lock" ? "Khóa tài khoản sinh viên" : "Mở khóa tài khoản sinh viên"}
                    confirmLabel={lockTarget.action === "lock" ? "Khóa tài khoản" : "Mở khóa"}
                    destructive={lockTarget.action === "lock"}
                    description={
                        <div className="flex flex-col gap-3">
                            <p>
                                {lockTarget.action === "lock"
                                    ? `Tài khoản của sinh viên "${lockTarget.name}" sẽ bị đăng xuất và không thể đăng nhập cho đến khi được mở khóa.`
                                    : `Mở khóa để sinh viên "${lockTarget.name}" có thể tiếp tục đăng nhập và sử dụng hệ thống.`}
                            </p>
                            <TextArea
                                label="Lý do (lưu vào nhật ký hệ thống)"
                                placeholder={
                                    lockTarget.action === "lock"
                                        ? "Ví dụ: Vi phạm quy chế nộp bài..."
                                        : "Ví dụ: Đã hoàn tất xác minh lại thông tin sinh viên..."
                                }
                                rows={3}
                                value={lockReason}
                                onChange={setLockReason}
                            />
                        </div>
                    }
                    onConfirm={handleConfirmLockToggle}
                />
            )}
        </div>
    );
}
