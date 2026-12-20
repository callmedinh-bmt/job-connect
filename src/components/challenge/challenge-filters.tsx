"use client";

import { useState, type FormEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FilterLines, SearchLg, XClose } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { WORK_MODES } from "@/modules/common/enums";
import { WORK_MODE_LABEL } from "@/modules/common/labels";
import { cx } from "@/utils/cx";
import type { FilterSkillOption } from "./types";

export interface ChallengeFiltersProps {
    fields: string[];
    skills: FilterSkillOption[];
    isStudent: boolean;
    aiEnabled: boolean;
}

const SORT_OPTIONS = [
    { value: "newest", label: "Mới nhất" },
    { value: "deadline", label: "Sắp hết hạn" },
    { value: "benefit", label: "Quyền lợi cao nhất" },
] as const;

export function ChallengeFilters({ fields, skills, isStudent, aiEnabled }: ChallengeFiltersProps) {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();

    const [q, setQ] = useState(searchParams.get("q") ?? "");
    const [location, setLocation] = useState(searchParams.get("location") ?? "");
    const [benefitMin, setBenefitMin] = useState(searchParams.get("benefitMin") ?? "");
    const [deadlineBefore, setDeadlineBefore] = useState(searchParams.get("deadlineBefore") ?? "");
    const [maxHours, setMaxHours] = useState(searchParams.get("maxHours") ?? "");
    const [minFit, setMinFit] = useState(searchParams.get("minFit") ?? "");
    const [showAdvanced, setShowAdvanced] = useState(
        Boolean(
            searchParams.get("location") ||
                searchParams.get("benefitMin") ||
                searchParams.get("deadlineBefore") ||
                searchParams.get("maxHours") ||
                searchParams.get("minFit") ||
                searchParams.getAll("skillId").length > 0,
        ),
    );

    const currentField = searchParams.get("field") ?? "";
    const currentWorkMode = searchParams.get("workMode") ?? "";
    const currentSort = searchParams.get("sort") ?? "newest";
    const selectedSkillIds = searchParams.getAll("skillId");

    const pushParams = (mutate: (params: URLSearchParams) => void) => {
        const next = new URLSearchParams(searchParams.toString());
        next.delete("cursor");
        mutate(next);
        const query = next.toString();
        router.push(query ? `${pathname}?${query}` : pathname);
    };

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        pushParams((p) => {
            if (q.trim()) p.set("q", q.trim());
            else p.delete("q");
            if (location.trim()) p.set("location", location.trim());
            else p.delete("location");
            if (benefitMin.trim()) p.set("benefitMin", benefitMin.trim());
            else p.delete("benefitMin");
            if (deadlineBefore.trim()) p.set("deadlineBefore", deadlineBefore.trim());
            else p.delete("deadlineBefore");
            if (maxHours.trim()) p.set("maxHours", maxHours.trim());
            else p.delete("maxHours");
            if (isStudent && aiEnabled && minFit.trim()) p.set("minFit", minFit.trim());
            else p.delete("minFit");
        });
    };

    const toggleSkill = (skillId: string) => {
        pushParams((p) => {
            const existing = p.getAll("skillId");
            p.delete("skillId");
            const next = existing.includes(skillId) ? existing.filter((id) => id !== skillId) : [...existing, skillId];
            for (const id of next) p.append("skillId", id);
        });
    };

    const hasActiveFilters = Boolean(
        searchParams.get("q") ||
            currentField ||
            currentWorkMode ||
            searchParams.get("location") ||
            searchParams.get("benefitMin") ||
            searchParams.get("deadlineBefore") ||
            searchParams.get("maxHours") ||
            searchParams.get("minFit") ||
            selectedSkillIds.length > 0,
    );

    const clearAll = () => {
        setQ("");
        setLocation("");
        setBenefitMin("");
        setDeadlineBefore("");
        setMaxHours("");
        setMinFit("");
        router.push(pathname);
    };

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-xl border border-secondary bg-primary p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                <div className="relative md:col-span-5">
                    <label htmlFor="challenge-search" className="sr-only">
                        Tìm kiếm bài toán
                    </label>
                    <SearchLg
                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-quaternary"
                        aria-hidden="true"
                    />
                    <input
                        id="challenge-search"
                        type="search"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="Tìm theo tên bài toán, mô tả (hỗ trợ có dấu & không dấu)…"
                        className="w-full rounded-lg border border-primary bg-primary py-2 pr-3 pl-9 text-sm text-primary placeholder:text-placeholder focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none"
                    />
                </div>

                <div className="md:col-span-2">
                    <label htmlFor="filter-field" className="sr-only">
                        Lĩnh vực
                    </label>
                    <select
                        id="filter-field"
                        value={currentField}
                        onChange={(e) =>
                            pushParams((p) => {
                                if (e.target.value) p.set("field", e.target.value);
                                else p.delete("field");
                            })
                        }
                        className="w-full rounded-lg border border-primary bg-primary px-3 py-2 text-sm text-primary focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none"
                    >
                        <option value="">Tất cả lĩnh vực</option>
                        {fields.map((f) => (
                            <option key={f} value={f}>
                                {f}
                            </option>
                        ))}
                    </select>
                </div>

                <div className="md:col-span-2">
                    <label htmlFor="filter-workmode" className="sr-only">
                        Hình thức làm việc
                    </label>
                    <select
                        id="filter-workmode"
                        value={currentWorkMode}
                        onChange={(e) =>
                            pushParams((p) => {
                                if (e.target.value) p.set("workMode", e.target.value);
                                else p.delete("workMode");
                            })
                        }
                        className="w-full rounded-lg border border-primary bg-primary px-3 py-2 text-sm text-primary focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none"
                    >
                        <option value="">Mọi hình thức</option>
                        {WORK_MODES.map((m) => (
                            <option key={m} value={m}>
                                {WORK_MODE_LABEL[m]}
                            </option>
                        ))}
                    </select>
                </div>

                <div className="md:col-span-3 flex items-center gap-2">
                    <label htmlFor="filter-sort" className="sr-only">
                        Sắp xếp
                    </label>
                    <select
                        id="filter-sort"
                        value={currentSort}
                        onChange={(e) =>
                            pushParams((p) => {
                                if (e.target.value && e.target.value !== "newest") p.set("sort", e.target.value);
                                else p.delete("sort");
                            })
                        }
                        className="w-full rounded-lg border border-primary bg-primary px-3 py-2 text-sm text-primary focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none"
                    >
                        {SORT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                                {opt.label}
                            </option>
                        ))}
                        {isStudent && aiEnabled && <option value="fit">Phù hợp nhất (% AI)</option>}
                    </select>
                    <Button type="submit" color="primary" size="sm">
                        Tìm
                    </Button>
                </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    aria-expanded={showAdvanced}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-secondary transition hover:text-brand-secondary"
                >
                    <FilterLines className="size-3.5" aria-hidden="true" />
                    {showAdvanced ? "Ẩn bộ lọc nâng cao" : "Bộ lọc nâng cao (địa điểm, kỹ năng, trợ cấp, hạn nộp, số giờ)"}
                </button>

                {hasActiveFilters && (
                    <button
                        type="button"
                        onClick={clearAll}
                        className="inline-flex items-center gap-1 text-xs font-medium text-brand-secondary hover:text-brand-secondary_hover"
                    >
                        <XClose className="size-3.5" aria-hidden="true" />
                        Xóa tất cả bộ lọc
                    </button>
                )}
            </div>

            {showAdvanced && (
                <div className="flex flex-col gap-4 border-t border-secondary pt-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                        <div className="flex flex-col gap-1">
                            <label htmlFor="filter-location" className="text-xs font-medium text-secondary">
                                Địa điểm
                            </label>
                            <input
                                id="filter-location"
                                type="text"
                                value={location}
                                onChange={(e) => setLocation(e.target.value)}
                                placeholder="VD: Hà Nội, TP.HCM"
                                className="rounded-lg border border-primary bg-primary px-3 py-1.5 text-sm text-primary placeholder:text-placeholder focus:border-brand focus:outline-none"
                            />
                        </div>

                        <div className="flex flex-col gap-1">
                            <label htmlFor="filter-benefit" className="text-xs font-medium text-secondary">
                                Trợ cấp tối thiểu (VNĐ)
                            </label>
                            <input
                                id="filter-benefit"
                                type="number"
                                min={0}
                                step={500000}
                                value={benefitMin}
                                onChange={(e) => setBenefitMin(e.target.value)}
                                placeholder="VD: 3000000"
                                className="tabular rounded-lg border border-primary bg-primary px-3 py-1.5 text-sm text-primary placeholder:text-placeholder focus:border-brand focus:outline-none"
                            />
                        </div>

                        <div className="flex flex-col gap-1">
                            <label htmlFor="filter-deadline" className="text-xs font-medium text-secondary">
                                Hạn nộp trước ngày
                            </label>
                            <input
                                id="filter-deadline"
                                type="date"
                                value={deadlineBefore}
                                onChange={(e) => setDeadlineBefore(e.target.value)}
                                className="tabular rounded-lg border border-primary bg-primary px-3 py-1.5 text-sm text-primary focus:border-brand focus:outline-none"
                            />
                        </div>

                        <div className="flex flex-col gap-1">
                            <label htmlFor="filter-hours" className="text-xs font-medium text-secondary">
                                Số giờ tối đa
                            </label>
                            <input
                                id="filter-hours"
                                type="number"
                                min={1}
                                max={40}
                                value={maxHours}
                                onChange={(e) => setMaxHours(e.target.value)}
                                placeholder="Tối đa 40 giờ"
                                className="tabular rounded-lg border border-primary bg-primary px-3 py-1.5 text-sm text-primary placeholder:text-placeholder focus:border-brand focus:outline-none"
                            />
                        </div>

                        {isStudent && aiEnabled && (
                            <div className="flex flex-col gap-1">
                                <label htmlFor="filter-minfit" className="text-xs font-medium text-secondary">
                                    % Phù hợp tối thiểu
                                </label>
                                <input
                                    id="filter-minfit"
                                    type="number"
                                    min={0}
                                    max={100}
                                    value={minFit}
                                    onChange={(e) => setMinFit(e.target.value)}
                                    placeholder="0 – 100"
                                    className="tabular rounded-lg border border-primary bg-primary px-3 py-1.5 text-sm text-primary placeholder:text-placeholder focus:border-brand focus:outline-none"
                                />
                            </div>
                        )}
                    </div>

                    {skills.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                            <span className="text-xs font-medium text-secondary">Kỹ năng</span>
                            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto py-0.5">
                                {skills.map((skill) => {
                                    const active = selectedSkillIds.includes(skill.id);
                                    return (
                                        <button
                                            key={skill.id}
                                            type="button"
                                            onClick={() => toggleSkill(skill.id)}
                                            aria-pressed={active}
                                            className={cx(
                                                "rounded-md border px-2.5 py-1 text-xs font-medium transition duration-150",
                                                active
                                                    ? "border-brand bg-brand-primary_alt text-brand-secondary"
                                                    : "border-secondary bg-primary text-secondary hover:bg-primary_hover",
                                            )}
                                        >
                                            {skill.name}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    <div className="flex justify-end">
                        <Button type="submit" color="secondary" size="sm">
                            Áp dụng bộ lọc
                        </Button>
                    </div>
                </div>
            )}
        </form>
    );
}
