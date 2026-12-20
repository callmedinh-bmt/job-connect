"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Edit01, Plus, Trash01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CursorPagination } from "@/components/shared/cursor-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError } from "@/components/shared/field-error";
import { FilterBar } from "@/components/shared/filter-bar";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError, useApiMutation, ApiError } from "@/components/shared/use-api";
import { formatNumber } from "@/lib/datetime";

export interface CatalogField {
    key: string;
    label: string;
    kind: "text" | "select";
    options?: { label: string; value: string }[];
    placeholder?: string;
    required?: boolean;
}

export type CatalogRow = { id: string } & Record<string, string | number | null>;

export interface CatalogManagerProps {
    /** Tên gọi ngắn của đối tượng, ví dụ "khoa". */
    entityLabel: string;
    /** Đường dẫn API gốc, ví dụ /api/v1/school/catalog/faculties. */
    endpoint: string;
    fields: CatalogField[];
    /** Cột chỉ đọc (số liệu đi kèm). */
    extraColumns?: { key: string; label: string }[];
    rows: CatalogRow[];
    /** Hiện ô tìm kiếm và phân trang (dùng cho danh sách dài như kỹ năng). */
    searchable?: boolean;
    nextCursor?: string | null;
}

const displayValue = (field: CatalogField, row: CatalogRow): string => {
    const v = row[field.key];
    if (v === null || v === undefined || v === "") return "—";
    if (field.kind === "select") return field.options?.find((o) => o.value === v)?.label ?? String(v);
    return String(v);
};

function FieldInput({ field, value, error, onChange, size = "md" }: { field: CatalogField; value: string; error?: string | null; onChange: (v: string) => void; size?: "sm" | "md" }) {
    return (
        <div className="flex min-w-0 flex-col gap-1">
            {field.kind === "select" ? (
                <NativeSelect
                    label={size === "md" ? field.label : undefined}
                    aria-label={field.label}
                    size={size}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    options={[{ label: "Chọn…", value: "" }, ...(field.options ?? [])]}
                />
            ) : (
                <Input
                    label={size === "md" ? field.label : undefined}
                    aria-label={field.label}
                    size={size === "md" ? "md" : "sm"}
                    value={value}
                    onChange={onChange}
                    placeholder={field.placeholder}
                    isInvalid={Boolean(error)}
                />
            )}
            <FieldError message={error} />
        </div>
    );
}

const emptyDraft = (fields: CatalogField[]): Record<string, string> => Object.fromEntries(fields.map((f) => [f.key, ""]));

function CreateForm({ entityLabel, endpoint, fields }: Pick<CatalogManagerProps, "entityLabel" | "endpoint" | "fields">) {
    const router = useRouter();
    const toast = useToast();
    const [draft, setDraft] = useState(() => emptyDraft(fields));
    const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
    const mutation = useApiMutation<Record<string, string>>(endpoint);

    const submit = async () => {
        const errors: Record<string, string> = {};
        for (const f of fields) if (f.required && !draft[f.key].trim()) errors[f.key] = `Nhập ${f.label.toLowerCase()}`;
        setLocalErrors(errors);
        if (Object.keys(errors).length > 0) return;
        const body = Object.fromEntries(Object.entries(draft).filter(([, v]) => v.trim() !== "").map(([k, v]) => [k, v.trim()]));
        try {
            await mutation.run(body);
            toast.success(`Đã thêm ${entityLabel}.`);
            setDraft(emptyDraft(fields));
            router.refresh();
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
            <h3 className="text-md font-semibold text-primary">Thêm {entityLabel}</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {fields.map((f) => (
                    <FieldInput key={f.key} field={f} value={draft[f.key]} error={localErrors[f.key] ?? mutation.fieldErrors[f.key]} onChange={(v) => setDraft((d) => ({ ...d, [f.key]: v }))} />
                ))}
            </div>
            <div>
                <Button type="submit" size="md" iconLeading={Plus} isLoading={mutation.isLoading}>
                    Thêm {entityLabel}
                </Button>
            </div>
        </form>
    );
}

function CatalogItem({ row, entityLabel, endpoint, fields, extraColumns = [], onDelete }: { row: CatalogRow; entityLabel: string; endpoint: string; fields: CatalogField[]; extraColumns?: CatalogManagerProps["extraColumns"]; onDelete: (row: CatalogRow) => void }) {
    const router = useRouter();
    const toast = useToast();
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState<Record<string, string>>({});
    const [error, setError] = useState<ApiError | null>(null);
    const [saving, setSaving] = useState(false);

    const start = () => {
        setDraft(Object.fromEntries(fields.map((f) => [f.key, String(row[f.key] ?? "")])));
        setError(null);
        setEditing(true);
    };

    const save = async () => {
        const changed = Object.fromEntries(fields.filter((f) => draft[f.key].trim() !== "" && draft[f.key].trim() !== String(row[f.key] ?? "")).map((f) => [f.key, draft[f.key].trim()]));
        if (Object.keys(changed).length === 0) {
            setEditing(false);
            return;
        }
        setSaving(true);
        setError(null);
        try {
            await apiFetch(`${endpoint}/${row.id}`, { method: "PATCH", body: changed });
            toast.success(`Đã cập nhật ${entityLabel}.`);
            setEditing(false);
            router.refresh();
        } catch (e) {
            if (e instanceof ApiError) setError(e);
            toast.error(describeError(e));
        } finally {
            setSaving(false);
        }
    };

    return (
        <li className="flex flex-col gap-3 p-4 lg:flex-row lg:items-start lg:justify-between">
            {editing ? (
                <form
                    noValidate
                    className="flex min-w-0 flex-1 flex-col gap-3"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void save();
                    }}
                >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        {fields.map((f) => (
                            <FieldInput key={f.key} field={f} size="sm" value={draft[f.key]} error={error?.fields[f.key]} onChange={(v) => setDraft((d) => ({ ...d, [f.key]: v }))} />
                        ))}
                    </div>
                    {error && Object.keys(error.fields).length === 0 && <FieldError message={error.message} />}
                    <div className="flex gap-2">
                        <Button type="submit" size="sm" isLoading={saving}>Lưu</Button>
                        <Button color="tertiary" size="sm" isDisabled={saving} onClick={() => setEditing(false)}>Hủy</Button>
                    </div>
                </form>
            ) : (
                <>
                    <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-2 xl:grid-cols-4">
                        {fields.map((f) => (
                            <div key={f.key} className="flex min-w-0 flex-col">
                                <dt className="text-xs text-quaternary">{f.label}</dt>
                                <dd className="text-sm font-medium break-words text-primary">{displayValue(f, row)}</dd>
                            </div>
                        ))}
                        {extraColumns.map((c) => (
                            <div key={c.key} className="flex min-w-0 flex-col">
                                <dt className="text-xs text-quaternary">{c.label}</dt>
                                <dd className="tabular text-sm text-secondary">{formatNumber(Number(row[c.key] ?? 0))}</dd>
                            </div>
                        ))}
                    </dl>
                    <div className="flex shrink-0 gap-2">
                        <Button color="secondary" size="sm" iconLeading={Edit01} onClick={start}>Sửa</Button>
                        <Button color="secondary-destructive" size="sm" iconLeading={Trash01} onClick={() => onDelete(row)}>Xóa</Button>
                    </div>
                </>
            )}
        </li>
    );
}

export function CatalogManager({ entityLabel, endpoint, fields, extraColumns, rows, searchable, nextCursor = null }: CatalogManagerProps) {
    const router = useRouter();
    const toast = useToast();
    const [target, setTarget] = useState<CatalogRow | null>(null);

    const remove = async () => {
        if (!target) return;
        await apiFetch(`${endpoint}/${target.id}`, { method: "DELETE" });
        toast.success(`Đã xóa ${entityLabel}.`);
        setTarget(null);
        router.refresh();
    };

    return (
        <div className="flex flex-col gap-4">
            <CreateForm entityLabel={entityLabel} endpoint={endpoint} fields={fields} />
            {searchable && <FilterBar fields={[{ type: "search", name: "q", label: `Tìm ${entityLabel}`, placeholder: "Tên hoặc mã định danh" }]} />}
            {rows.length === 0 ? (
                <div className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
                    <EmptyState title={`Chưa có ${entityLabel} nào`} description={`Dùng biểu mẫu phía trên để thêm ${entityLabel} đầu tiên.`} />
                </div>
            ) : (
                <ul aria-label={`Danh sách ${entityLabel}`} className="divide-y divide-secondary rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
                    {rows.map((row) => (
                        <CatalogItem key={row.id} row={row} entityLabel={entityLabel} endpoint={endpoint} fields={fields} extraColumns={extraColumns} onDelete={setTarget} />
                    ))}
                </ul>
            )}
            {searchable && rows.length > 0 && <CursorPagination nextCursor={nextCursor} shown={rows.length} />}
            {target && (
                <ConfirmDialog
                    isOpen
                    onOpenChange={(open) => !open && setTarget(null)}
                    destructive
                    title={`Xóa ${entityLabel}?`}
                    description={`Xóa “${String(target[fields[0]?.key ?? "id"] ?? "")}”. Nếu ${entityLabel} này đang được sử dụng, hệ thống sẽ từ chối và giữ nguyên dữ liệu.`}
                    confirmLabel="Xóa"
                    onConfirm={remove}
                />
            )}
        </div>
    );
}
