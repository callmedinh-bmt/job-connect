"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckVerified02, Edit02, LinkExternal01, Plus, SearchLg, Trash01 } from "@untitledui/icons";
import { Badge, BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError } from "@/components/shared/field-error";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { SKILL_LEVEL_LABELS, type ProfileCatalogData, type StudentSkillItem } from "./profile-types";

export function ProfileSkillsPanel({
    skills,
    catalogSkills,
}: {
    skills: StudentSkillItem[];
    catalogSkills: ProfileCatalogData["skills"];
}) {
    const router = useRouter();
    const toast = useToast();

    const [search, setSearch] = useState("");
    const [selectedSkillId, setSelectedSkillId] = useState("");
    const [level, setLevel] = useState("3");
    const [evidenceUrl, setEvidenceUrl] = useState("");
    const [formError, setFormError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const [editingId, setEditingId] = useState<string | null>(null);
    const [editLevel, setEditLevel] = useState("3");
    const [editEvidenceUrl, setEditEvidenceUrl] = useState("");
    const [editError, setEditError] = useState<string | null>(null);
    const [updating, setUpdating] = useState(false);

    const [deleteTarget, setDeleteTarget] = useState<StudentSkillItem | null>(null);

    const existingIds = useMemo(() => new Set(skills.map((s) => s.skillId)), [skills]);

    const availableSkills = useMemo(() => {
        const q = search.trim().toLowerCase();
        return catalogSkills.filter((s) => {
            if (existingIds.has(s.id)) return false;
            if (!q) return true;
            return s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q);
        });
    }, [catalogSkills, existingIds, search]);

    const handleAdd = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedSkillId) {
            setFormError("Vui lòng chọn kỹ năng từ danh mục.");
            return;
        }
        const trimmedUrl = evidenceUrl.trim();
        if (trimmedUrl && !trimmedUrl.startsWith("https://")) {
            setFormError("Liên kết bằng chứng phải bắt đầu bằng https://");
            return;
        }
        setSaving(true);
        setFormError(null);
        try {
            await apiFetch("/api/v1/student/skills", {
                method: "POST",
                body: {
                    skillId: selectedSkillId,
                    level: Number(level),
                    evidenceUrl: trimmedUrl || null,
                },
            });
            setSelectedSkillId("");
            setLevel("3");
            setEvidenceUrl("");
            toast.success("Đã thêm kỹ năng vào hồ sơ.");
            router.refresh();
        } catch (err) {
            setFormError(describeError(err));
        } finally {
            setSaving(false);
        }
    };

    const startEdit = (item: StudentSkillItem) => {
        setEditingId(item.id);
        setEditLevel(String(item.level));
        setEditEvidenceUrl(item.evidenceUrl ?? "");
        setEditError(null);
    };

    const handleUpdate = async (id: string) => {
        const trimmedUrl = editEvidenceUrl.trim();
        if (trimmedUrl && !trimmedUrl.startsWith("https://")) {
            setEditError("Liên kết bằng chứng phải bắt đầu bằng https://");
            return;
        }
        setUpdating(true);
        setEditError(null);
        try {
            await apiFetch(`/api/v1/student/skills/${id}`, {
                method: "PATCH",
                body: { level: Number(editLevel), evidenceUrl: trimmedUrl || null },
            });
            setEditingId(null);
            toast.success("Đã cập nhật kỹ năng.");
            router.refresh();
        } catch (err) {
            setEditError(describeError(err));
        } finally {
            setUpdating(false);
        }
    };

    const handleDelete = async () => {
        if (!deleteTarget) return;
        await apiFetch(`/api/v1/student/skills/${deleteTarget.id}`, { method: "DELETE" });
        toast.success(`Đã xóa kỹ năng ${deleteTarget.name}.`);
        router.refresh();
    };

    return (
        <div className="flex flex-col gap-6">
            {/* Form thêm kỹ năng */}
            <form onSubmit={handleAdd} className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                <div className="flex flex-col gap-0.5">
                    <h2 className="text-md font-semibold text-primary">Thêm kỹ năng mới</h2>
                    <p className="text-sm text-tertiary">
                        Kỹ năng có kèm liên kết bằng chứng (repo GitHub, chứng chỉ, bài viết) sẽ được đánh dấu xác thực bằng chứng với doanh nghiệp.
                    </p>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                    <div className="md:col-span-3">
                        <Input
                            label="Lọc danh mục kỹ năng"
                            icon={SearchLg}
                            value={search}
                            onChange={setSearch}
                            placeholder="Tìm tên kỹ năng..."
                        />
                    </div>
                    <div className="md:col-span-3">
                        <NativeSelect
                            label="Chọn kỹ năng"
                            value={selectedSkillId}
                            onChange={(e) => {
                                setSelectedSkillId(e.target.value);
                                if (formError) setFormError(null);
                            }}
                            options={[
                                { label: availableSkills.length > 0 ? "-- Chọn kỹ năng --" : "Không còn kỹ năng phù hợp", value: "" },
                                ...availableSkills.map((s) => ({ label: `${s.name} (${s.category})`, value: s.id })),
                            ]}
                        />
                    </div>
                    <div className="md:col-span-3">
                        <NativeSelect
                            label="Mức độ thành thạo"
                            value={level}
                            onChange={(e) => setLevel(e.target.value)}
                            options={[1, 2, 3, 4, 5].map((lv) => ({
                                label: `${lv}/5 — ${SKILL_LEVEL_LABELS[lv]}`,
                                value: String(lv),
                            }))}
                        />
                    </div>
                    <div className="md:col-span-3">
                        <Input
                            label="Link bằng chứng (tùy chọn)"
                            type="url"
                            value={evidenceUrl}
                            onChange={(v) => {
                                setEvidenceUrl(v);
                                if (formError) setFormError(null);
                            }}
                            placeholder="https://github.com/..."
                        />
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                    <FieldError message={formError} />
                    <Button type="submit" color="primary" size="md" iconLeading={Plus} isLoading={saving} className="ml-auto">
                        Thêm kỹ năng
                    </Button>
                </div>
            </form>

            {/* Danh sách kỹ năng hiện có */}
            <section aria-labelledby="skills-list-heading" className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                <div className="flex items-center justify-between gap-2">
                    <h2 id="skills-list-heading" className="text-md font-semibold text-primary">
                        Kỹ năng đã khai báo ({skills.length})
                    </h2>
                    <span className="text-sm text-tertiary">Khuyến nghị tối thiểu 3 kỹ năng</span>
                </div>

                {skills.length === 0 ? (
                    <EmptyState
                        title="Chưa có kỹ năng nào"
                        description="Thêm ít nhất 3 kỹ năng kèm mức độ để hệ thống gợi ý các bài toán phù hợp nhất với bạn."
                        className="py-8"
                    />
                ) : (
                    <ul className="divide-y divide-secondary">
                        {skills.map((item) => {
                            const isEditing = editingId === item.id;
                            return (
                                <li key={item.id} className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0">
                                    {isEditing ? (
                                        <div className="flex flex-col gap-3 rounded-lg bg-secondary p-4">
                                            <p className="text-sm font-semibold text-primary">Chỉnh sửa: {item.name}</p>
                                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                                <NativeSelect
                                                    label="Mức độ"
                                                    value={editLevel}
                                                    onChange={(e) => setEditLevel(e.target.value)}
                                                    options={[1, 2, 3, 4, 5].map((lv) => ({
                                                        label: `${lv}/5 — ${SKILL_LEVEL_LABELS[lv]}`,
                                                        value: String(lv),
                                                    }))}
                                                />
                                                <Input
                                                    label="Link bằng chứng (https://)"
                                                    type="url"
                                                    value={editEvidenceUrl}
                                                    onChange={setEditEvidenceUrl}
                                                    placeholder="https://github.com/..."
                                                />
                                            </div>
                                            <FieldError message={editError} />
                                            <div className="flex justify-end gap-2">
                                                <Button color="secondary" size="sm" isDisabled={updating} onClick={() => setEditingId(null)}>
                                                    Hủy
                                                </Button>
                                                <Button color="primary" size="sm" isLoading={updating} onClick={() => handleUpdate(item.id)}>
                                                    Lưu
                                                </Button>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                            <div className="flex min-w-0 flex-col gap-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="text-sm font-semibold text-primary">{item.name}</span>
                                                    <Badge color="gray" size="sm">
                                                        {item.category}
                                                    </Badge>
                                                    <Badge color="brand" size="sm">
                                                        <span className="tabular">Mức {item.level}/5</span>
                                                    </Badge>
                                                    {item.evidenceUrl && (
                                                        <BadgeWithIcon color="success" size="sm" iconLeading={CheckVerified02}>
                                                            Có bằng chứng
                                                        </BadgeWithIcon>
                                                    )}
                                                </div>
                                                <p className="text-xs text-tertiary">
                                                    {SKILL_LEVEL_LABELS[item.level] ?? ""}
                                                    {item.evidenceUrl && (
                                                        <>
                                                            {" · "}
                                                            <a
                                                                href={item.evidenceUrl}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="inline-flex items-center gap-1 text-brand-secondary hover:underline"
                                                            >
                                                                Xem bằng chứng
                                                                <LinkExternal01 className="size-3" aria-hidden="true" />
                                                            </a>
                                                        </>
                                                    )}
                                                </p>
                                            </div>

                                            <div className="flex shrink-0 items-center gap-2">
                                                <Button color="secondary" size="xs" iconLeading={Edit02} onClick={() => startEdit(item)}>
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
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>

            <ConfirmDialog
                isOpen={deleteTarget !== null}
                onOpenChange={(open) => !open && setDeleteTarget(null)}
                title="Xóa kỹ năng khỏi hồ sơ?"
                description={
                    <>
                        Kỹ năng <strong className="font-semibold text-primary">{deleteTarget?.name}</strong> sẽ bị gỡ khỏi hồ sơ và hệ thống sẽ tính lại điểm gợi ý AI.
                    </>
                }
                confirmLabel="Xóa kỹ năng"
                destructive
                onConfirm={handleDelete}
            />
        </div>
    );
}
