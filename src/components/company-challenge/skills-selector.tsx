"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Plus, SearchLg, Trash01 } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { FieldError } from "@/components/shared/field-error";
import type { SkillKind } from "@/modules/common/enums";
import type { CatalogSkill, DraftSkillInput } from "./types";

export interface SkillsSelectorProps {
    catalog: CatalogSkill[];
    value: DraftSkillInput[];
    onChange: (next: DraftSkillInput[]) => void;
    disabled?: boolean;
    error?: string | null;
}

const LEVEL_OPTIONS = [
    { label: "Mức 1 – Cơ bản", value: "1" },
    { label: "Mức 2 – Làm quen", value: "2" },
    { label: "Mức 3 – Thành thạo", value: "3" },
    { label: "Mức 4 – Nâng cao", value: "4" },
    { label: "Mức 5 – Chuyên sâu", value: "5" },
];

export function SkillsSelector({ catalog, value, onChange, disabled = false, error }: SkillsSelectorProps) {
    const [search, setSearch] = useState("");
    const [selectedSkillId, setSelectedSkillId] = useState("");
    const [selectedKind, setSelectedKind] = useState<SkillKind>("REQUIRED");
    const [selectedLevel, setSelectedLevel] = useState("3");

    const catalogMap = useMemo(() => new Map(catalog.map((s) => [s.id, s])), [catalog]);
    const selectedIds = useMemo(() => new Set(value.map((v) => v.skillId)), [value]);

    const availableSkills = useMemo(() => {
        const q = search.trim().toLowerCase();
        return catalog.filter((s) => {
            if (selectedIds.has(s.id)) return false;
            if (!q) return true;
            return s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q);
        });
    }, [catalog, selectedIds, search]);

    const effectiveSkillId =
        selectedSkillId && availableSkills.some((s) => s.id === selectedSkillId)
            ? selectedSkillId
            : (availableSkills[0]?.id ?? "");

    const hasRequired = value.some((s) => s.kind === "REQUIRED");

    const addSkill = () => {
        if (disabled || !effectiveSkillId || value.length >= 30) return;
        onChange([
            ...value,
            {
                skillId: effectiveSkillId,
                kind: selectedKind,
                level: Number(selectedLevel) || 3,
            },
        ]);
        setSelectedSkillId("");
    };

    const removeSkill = (skillId: string) => {
        if (disabled) return;
        onChange(value.filter((s) => s.skillId !== skillId));
    };

    const updateSkill = (skillId: string, patch: Partial<DraftSkillInput>) => {
        if (disabled) return;
        onChange(value.map((s) => (s.skillId === skillId ? { ...s, ...patch } : s)));
    };

    return (
        <div className="flex flex-col gap-4">
            {!disabled && (
                <div className="flex flex-col gap-3 rounded-xl border border-secondary bg-secondary_subtle p-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                        <div className="sm:col-span-4">
                            <Input
                                label="Tìm kỹ năng"
                                icon={SearchLg}
                                value={search}
                                onChange={setSearch}
                                placeholder="Nhập tên kỹ năng..."
                            />
                        </div>
                        <div className="sm:col-span-4">
                            <NativeSelect
                                label="Chọn kỹ năng"
                                value={effectiveSkillId}
                                onChange={(e) => setSelectedSkillId(e.target.value)}
                                options={
                                    availableSkills.length > 0
                                        ? availableSkills.map((s) => ({
                                              label: `${s.name} (${s.category})`,
                                              value: s.id,
                                          }))
                                        : [{ label: "Không còn kỹ năng phù hợp", value: "" }]
                                }
                            />
                        </div>
                        <div className="sm:col-span-2">
                            <NativeSelect
                                label="Loại"
                                value={selectedKind}
                                onChange={(e) => setSelectedKind(e.target.value as SkillKind)}
                                options={[
                                    { label: "Bắt buộc", value: "REQUIRED" },
                                    { label: "Ưu tiên", value: "PREFERRED" },
                                ]}
                            />
                        </div>
                        <div className="sm:col-span-2">
                            <NativeSelect
                                label="Mức độ"
                                value={selectedLevel}
                                onChange={(e) => setSelectedLevel(e.target.value)}
                                options={LEVEL_OPTIONS}
                            />
                        </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-xs text-tertiary">
                            Cần ít nhất 1 kỹ năng bắt buộc để hệ thống tính điểm phù hợp và gửi duyệt.
                        </p>
                        <Button
                            type="button"
                            color="secondary"
                            size="sm"
                            iconLeading={Plus}
                            isDisabled={!effectiveSkillId || value.length >= 30}
                            onClick={addSkill}
                        >
                            Thêm kỹ năng
                        </Button>
                    </div>
                </div>
            )}

            {!hasRequired && (
                <p className="flex items-center gap-1.5 text-sm text-warning-primary">
                    <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                    Chưa có kỹ năng bắt buộc nào được chọn.
                </p>
            )}

            <FieldError message={error} />

            {value.length > 0 ? (
                <ul className="divide-y divide-secondary rounded-xl border border-secondary bg-primary">
                    {value.map((item) => {
                        const info = catalogMap.get(item.skillId);
                        return (
                            <li
                                key={item.skillId}
                                className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
                            >
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-medium text-primary">
                                        {info?.name ?? item.skillId}
                                    </span>
                                    <Badge
                                        size="sm"
                                        type="color"
                                        color={item.kind === "REQUIRED" ? "brand" : "gray"}
                                    >
                                        {item.kind === "REQUIRED" ? "Bắt buộc" : "Ưu tiên"}
                                    </Badge>
                                </div>

                                {!disabled ? (
                                    <div className="flex flex-wrap items-center gap-2">
                                        <NativeSelect
                                            aria-label={`Loại kỹ năng ${info?.name ?? ""}`}
                                            size="sm"
                                            value={item.kind}
                                            onChange={(e) =>
                                                updateSkill(item.skillId, { kind: e.target.value as SkillKind })
                                            }
                                            options={[
                                                { label: "Bắt buộc", value: "REQUIRED" },
                                                { label: "Ưu tiên", value: "PREFERRED" },
                                            ]}
                                            className="w-28"
                                        />
                                        <NativeSelect
                                            aria-label={`Mức độ kỹ năng ${info?.name ?? ""}`}
                                            size="sm"
                                            value={String(item.level)}
                                            onChange={(e) =>
                                                updateSkill(item.skillId, { level: Number(e.target.value) })
                                            }
                                            options={LEVEL_OPTIONS}
                                            className="w-36"
                                        />
                                        <Button
                                            type="button"
                                            color="tertiary-destructive"
                                            size="sm"
                                            iconLeading={Trash01}
                                            aria-label={`Xóa kỹ năng ${info?.name ?? ""}`}
                                            onClick={() => removeSkill(item.skillId)}
                                        />
                                    </div>
                                ) : (
                                    <span className="tabular text-xs text-tertiary">Mức {item.level}/5</span>
                                )}
                            </li>
                        );
                    })}
                </ul>
            ) : (
                <p className="text-sm text-tertiary">Chưa chọn kỹ năng nào.</p>
            )}
        </div>
    );
}
