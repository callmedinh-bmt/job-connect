"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Award01, Briefcase01, Code02, Edit02, LinkExternal01, Plus, Trash01 } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { TextArea } from "@/components/base/textarea/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter } from "@/components/shared/form-section";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDate } from "@/lib/datetime";
import { PROJECT_KIND, type ProjectKind } from "@/modules/common/enums";
import { PROJECT_KIND_LABEL } from "@/modules/common/labels";
import type { ProfileCatalogData, StudentProjectItem } from "./profile-types";

interface ProjectFormState {
    kind: ProjectKind;
    title: string;
    description: string;
    url: string;
    issuer: string;
    startedAt: string;
    endedAt: string;
    skillIds: string[];
}

const EMPTY_FORM: ProjectFormState = {
    kind: "PROJECT",
    title: "",
    description: "",
    url: "",
    issuer: "",
    startedAt: "",
    endedAt: "",
    skillIds: [],
};

const KIND_ICON = {
    PROJECT: Code02,
    CERTIFICATE: Award01,
    EXPERIENCE: Briefcase01,
} as const;

export function ProfileProjectsPanel({
    projects,
    catalogSkills,
}: {
    projects: StudentProjectItem[];
    catalogSkills: ProfileCatalogData["skills"];
}) {
    const router = useRouter();
    const toast = useToast();

    const [formOpen, setFormOpen] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [form, setForm] = useState<ProjectFormState>(EMPTY_FORM);
    const [skillToAdd, setSkillToAdd] = useState("");
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState<StudentProjectItem | null>(null);

    const skillNameById = useMemo(
        () => new Map(catalogSkills.map((s) => [s.id, s.name])),
        [catalogSkills],
    );

    const openCreate = (kind: ProjectKind = "PROJECT") => {
        setEditingId(null);
        setForm({ ...EMPTY_FORM, kind });
        setErrors({});
        setFormOpen(true);
    };

    const openEdit = (item: StudentProjectItem) => {
        setEditingId(item.id);
        setForm({
            kind: item.kind,
            title: item.title,
            description: item.description,
            url: item.url ?? "",
            issuer: item.issuer ?? "",
            startedAt: item.startedAt ?? "",
            endedAt: item.endedAt ?? "",
            skillIds: item.skillIds,
        });
        setErrors({});
        setFormOpen(true);
    };

    const addSkillTag = (skillId: string) => {
        if (!skillId || form.skillIds.includes(skillId)) return;
        setForm((prev) => ({ ...prev, skillIds: [...prev.skillIds, skillId] }));
        setSkillToAdd("");
    };

    const removeSkillTag = (skillId: string) => {
        setForm((prev) => ({ ...prev, skillIds: prev.skillIds.filter((id) => id !== skillId) }));
    };

    const validate = (): boolean => {
        const next: Record<string, string> = {};
        if (form.title.trim().length < 2) next.title = "Tiêu đề tối thiểu 2 ký tự.";
        if (form.url.trim() && !form.url.trim().startsWith("https://")) {
            next.url = "Liên kết phải bắt đầu bằng https://";
        }
        if (form.startedAt && form.endedAt && form.endedAt < form.startedAt) {
            next.endedAt = "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.";
        }
        if (form.description.length > 3000) next.description = "Mô tả tối đa 3000 ký tự.";
        setErrors(next);
        return Object.keys(next).length === 0;
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!validate()) return;
        setSaving(true);
        const payload = {
            kind: form.kind,
            title: form.title.trim(),
            description: form.description.trim(),
            url: form.url.trim() || null,
            issuer: form.issuer.trim() || null,
            startedAt: form.startedAt || null,
            endedAt: form.endedAt || null,
            skillIds: form.skillIds,
        };
        try {
            if (editingId) {
                await apiFetch(`/api/v1/student/projects/${editingId}`, { method: "PATCH", body: payload });
                toast.success("Đã cập nhật mục hồ sơ.");
            } else {
                await apiFetch("/api/v1/student/projects", { method: "POST", body: payload });
                toast.success("Đã thêm vào hồ sơ.");
            }
            setFormOpen(false);
            setEditingId(null);
            setForm(EMPTY_FORM);
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async () => {
        if (!deleteTarget) return;
        await apiFetch(`/api/v1/student/projects/${deleteTarget.id}`, { method: "DELETE" });
        toast.success(`Đã xóa "${deleteTarget.title}".`);
        router.refresh();
    };

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                    <h2 className="text-md font-semibold text-primary">Dự án, chứng chỉ và kinh nghiệm ({projects.length})</h2>
                    <p className="text-sm text-tertiary">Thêm dự án thực tế kèm link GitHub, chứng chỉ chuyên môn hoặc kinh nghiệm thực tập.</p>
                </div>
                {!formOpen && (
                    <div className="flex flex-wrap items-center gap-2">
                        <Button color="primary" size="md" iconLeading={Plus} onClick={() => openCreate("PROJECT")}>
                            Thêm dự án
                        </Button>
                        <Button color="secondary" size="md" iconLeading={Award01} onClick={() => openCreate("CERTIFICATE")}>
                            Thêm chứng chỉ
                        </Button>
                    </div>
                )}
            </div>

            {formOpen && (
                <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                    <h3 className="text-md font-semibold text-primary">
                        {editingId ? "Chỉnh sửa mục hồ sơ" : `Thêm ${PROJECT_KIND_LABEL[form.kind].toLowerCase()}`}
                    </h3>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <NativeSelect
                            label="Phân loại"
                            value={form.kind}
                            onChange={(e) => setForm((p) => ({ ...p, kind: e.target.value as ProjectKind }))}
                            options={PROJECT_KIND.map((k) => ({ label: PROJECT_KIND_LABEL[k], value: k }))}
                        />
                        <div className="flex flex-col gap-1">
                            <Input
                                label="Tiêu đề"
                                isRequired
                                value={form.title}
                                onChange={(v) => setForm((p) => ({ ...p, title: v }))}
                                isInvalid={Boolean(errors.title)}
                                placeholder={form.kind === "CERTIFICATE" ? "AWS Certified Cloud Practitioner" : "Hệ thống đặt lịch khám bệnh"}
                            />
                            <FieldError message={errors.title} />
                        </div>
                        <div className="flex flex-col gap-1">
                            <Input
                                label={form.kind === "CERTIFICATE" ? "Đơn vị cấp chứng chỉ" : "Tổ chức / Môn học (tùy chọn)"}
                                value={form.issuer}
                                onChange={(v) => setForm((p) => ({ ...p, issuer: v }))}
                                placeholder={form.kind === "CERTIFICATE" ? "Amazon Web Services" : "PTIT / Đồ án tốt nghiệp"}
                            />
                        </div>
                        <div className="flex flex-col gap-1">
                            <Input
                                label="Liên kết GitHub / Demo / Chứng chỉ (https://)"
                                type="url"
                                value={form.url}
                                onChange={(v) => setForm((p) => ({ ...p, url: v }))}
                                isInvalid={Boolean(errors.url)}
                                placeholder="https://github.com/username/project"
                            />
                            <FieldError message={errors.url} />
                        </div>
                        <Input
                            label="Ngày bắt đầu"
                            type="date"
                            value={form.startedAt}
                            onChange={(v) => setForm((p) => ({ ...p, startedAt: v }))}
                        />
                        <div className="flex flex-col gap-1">
                            <Input
                                label="Ngày kết thúc (bỏ trống nếu đang thực hiện)"
                                type="date"
                                value={form.endedAt}
                                onChange={(v) => setForm((p) => ({ ...p, endedAt: v }))}
                                isInvalid={Boolean(errors.endedAt)}
                            />
                            <FieldError message={errors.endedAt} />
                        </div>
                    </div>

                    <div className="flex flex-col gap-1">
                        <TextArea
                            label="Mô tả vai trò, công nghệ và kết quả đạt được"
                            rows={4}
                            value={form.description}
                            onChange={(v) => setForm((p) => ({ ...p, description: v }))}
                            isInvalid={Boolean(errors.description)}
                            placeholder="Nêu rõ bài toán, công nghệ sử dụng và kết quả đo được..."
                        />
                        <div className="flex items-center justify-between gap-2">
                            <FieldError message={errors.description} />
                            <CharCounter value={form.description} max={3000} className="ml-auto" />
                        </div>
                    </div>

                    <div className="flex flex-col gap-2">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                            <NativeSelect
                                label="Kỹ năng liên quan"
                                value={skillToAdd}
                                onChange={(e) => addSkillTag(e.target.value)}
                                options={[
                                    { label: "-- Chọn kỹ năng để gắn thẻ --", value: "" },
                                    ...catalogSkills
                                        .filter((s) => !form.skillIds.includes(s.id))
                                        .map((s) => ({ label: s.name, value: s.id })),
                                ]}
                                className="sm:max-w-xs"
                            />
                        </div>
                        {form.skillIds.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                                {form.skillIds.map((id) => (
                                    <button
                                        key={id}
                                        type="button"
                                        onClick={() => removeSkillTag(id)}
                                        className="inline-flex items-center gap-1 rounded-md bg-secondary px-2.5 py-1 text-xs font-medium text-secondary ring-1 ring-secondary transition hover:bg-primary_hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                        aria-label={`Gỡ kỹ năng ${skillNameById.get(id) ?? id}`}
                                    >
                                        <span>{skillNameById.get(id) ?? "Kỹ năng"}</span>
                                        <span aria-hidden="true">×</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="flex flex-col-reverse gap-3 border-t border-secondary pt-4 sm:flex-row sm:justify-end">
                        <Button
                            type="button"
                            color="secondary"
                            size="md"
                            isDisabled={saving}
                            onClick={() => {
                                setFormOpen(false);
                                setEditingId(null);
                            }}
                        >
                            Hủy
                        </Button>
                        <Button type="submit" color="primary" size="md" isLoading={saving}>
                            {editingId ? "Cập nhật" : "Lưu vào hồ sơ"}
                        </Button>
                    </div>
                </form>
            )}

            {projects.length === 0 ? (
                <div className="rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                    <EmptyState
                        icon={Code02}
                        title="Chưa có dự án hoặc chứng chỉ nào"
                        description="Dự án thực tế và chứng chỉ giúp doanh nghiệp đánh giá năng lực rõ hơn so với chỉ liệt kê kỹ năng."
                        action={
                            <Button color="secondary" size="sm" iconLeading={Plus} onClick={() => openCreate("PROJECT")}>
                                Thêm dự án đầu tiên
                            </Button>
                        }
                        className="py-8"
                    />
                </div>
            ) : (
                <ul className="flex flex-col gap-4">
                    {projects.map((item) => {
                        const Icon = KIND_ICON[item.kind];
                        return (
                            <li key={item.id} className="flex flex-col gap-3 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                                    <div className="flex min-w-0 flex-col gap-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <Icon className="size-4 shrink-0 text-fg-brand-secondary" aria-hidden="true" />
                                            <h3 className="text-md font-semibold text-primary">{item.title}</h3>
                                            <Badge color="gray" size="sm">
                                                {PROJECT_KIND_LABEL[item.kind]}
                                            </Badge>
                                        </div>
                                        <p className="text-sm text-tertiary">
                                            {[
                                                item.issuer,
                                                item.startedAt
                                                    ? `${formatDate(item.startedAt)} — ${item.endedAt ? formatDate(item.endedAt) : "Hiện tại"}`
                                                    : null,
                                            ]
                                                .filter(Boolean)
                                                .join(" · ") || "Chưa ghi thời gian"}
                                        </p>
                                    </div>

                                    <div className="flex shrink-0 items-center gap-2">
                                        <Button color="secondary" size="xs" iconLeading={Edit02} onClick={() => openEdit(item)}>
                                            Sửa
                                        </Button>
                                        <Button
                                            color="tertiary-destructive"
                                            size="xs"
                                            iconLeading={Trash01}
                                            onClick={() => setDeleteTarget(item)}
                                        >
                                            Xóa
                                        </Button>
                                    </div>
                                </div>

                                {item.description && <p className="whitespace-pre-line text-sm text-secondary">{item.description}</p>}

                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex flex-wrap gap-1.5">
                                        {item.skillIds.map((sid) => (
                                            <Badge key={sid} color="brand" size="sm">
                                                {skillNameById.get(sid) ?? "Kỹ năng"}
                                            </Badge>
                                        ))}
                                    </div>
                                    {item.url && (
                                        <a
                                            href={item.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 text-sm font-medium text-brand-secondary hover:underline"
                                        >
                                            Mở liên kết
                                            <LinkExternal01 className="size-4" aria-hidden="true" />
                                        </a>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}

            <ConfirmDialog
                isOpen={deleteTarget !== null}
                onOpenChange={(open) => !open && setDeleteTarget(null)}
                title="Xóa mục này khỏi hồ sơ?"
                description={
                    <>
                        Mục <strong className="font-semibold text-primary">{deleteTarget?.title}</strong> sẽ bị xóa vĩnh viễn khỏi hồ sơ sinh viên.
                    </>
                }
                confirmLabel="Xóa"
                destructive
                onConfirm={handleDelete}
            />
        </div>
    );
}
