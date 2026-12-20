"use client";

import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bookmark, BookmarkCheck, FilterLines, SearchLg, XClose } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Slider } from "@/components/base/slider/slider";
import { useToast } from "@/components/shared/toast";
import { APPLICATION_STATUS_LABEL } from "@/modules/common/labels";
import type { ApplicantSortKey, ApplicantsFilterState, FilterOption } from "./types";

export interface ApplicantsFiltersProps {
    challengeId: string;
    filters: ApplicantsFilterState;
    majors: FilterOption[];
    skills: FilterOption[];
    gpaFilterEnabled: boolean;
    aiEnabled: boolean;
}

interface SavedFilterPreset {
    id: string;
    name: string;
    query: string;
}

const DEFAULT_FILTERS: ApplicantsFilterState = {
    q: "",
    status: "",
    majorId: "",
    skillIds: [],
    minGpa: "",
    fitMin: null,
    fitMax: null,
    potentialMin: null,
    workScoreMin: null,
    requiredMet: false,
    hasEvidence: false,
    hasPrevious: false,
    sort: "applied",
};

const STORAGE_EVENT = "jobconnect:local-storage";

function subscribeStorage(cb: () => void) {
    window.addEventListener("storage", cb);
    window.addEventListener(STORAGE_EVENT, cb);
    return () => {
        window.removeEventListener("storage", cb);
        window.removeEventListener(STORAGE_EVENT, cb);
    };
}

function readRawStorage(key: string): string {
    try {
        return window.localStorage.getItem(key) ?? "";
    } catch {
        return "";
    }
}

function buildQueryFromFilters(f: ApplicantsFilterState): URLSearchParams {
    const qs = new URLSearchParams();
    if (f.q.trim()) qs.set("q", f.q.trim());
    if (f.status) qs.set("status", f.status);
    if (f.majorId) qs.set("majorId", f.majorId);
    for (const sid of f.skillIds) qs.append("skillIds", sid);
    if (f.minGpa.trim()) qs.set("minGpa", f.minGpa.trim());
    if (f.fitMin !== null && f.fitMin > 0) qs.set("fitMin", String(f.fitMin));
    if (f.fitMax !== null && f.fitMax < 100) qs.set("fitMax", String(f.fitMax));
    if (f.potentialMin !== null) qs.set("potentialMin", String(f.potentialMin));
    if (f.workScoreMin !== null) qs.set("workScoreMin", String(f.workScoreMin));
    if (f.requiredMet) qs.set("requiredMet", "true");
    if (f.hasEvidence) qs.set("hasEvidence", "true");
    if (f.hasPrevious) qs.set("hasPrevious", "true");
    if (f.sort && f.sort !== "applied") qs.set("sort", f.sort);
    return qs;
}

export function ApplicantsFilters({
    challengeId,
    filters,
    majors,
    skills,
    gpaFilterEnabled,
    aiEnabled,
}: ApplicantsFiltersProps) {
    const router = useRouter();
    const pathname = usePathname();
    const toast = useToast();
    const storageKey = `jobconnect:applicants-saved-filters:${challengeId}`;

    const [searchDraft, setSearchDraft] = useState<{ base: string; value: string }>({ base: filters.q, value: filters.q });
    const [gpaDraft, setGpaDraft] = useState<{ base: string; value: string }>({ base: filters.minGpa, value: filters.minGpa });
    const fitBaseKey = `${filters.fitMin ?? 0}-${filters.fitMax ?? 100}`;
    const [fitDraft, setFitDraft] = useState<{ base: string; value: [number, number] }>({
        base: fitBaseKey,
        value: [filters.fitMin ?? 0, filters.fitMax ?? 100],
    });

    const searchText = searchDraft.base === filters.q ? searchDraft.value : filters.q;
    const minGpaText = gpaDraft.base === filters.minGpa ? gpaDraft.value : filters.minGpa;
    const fitRange: [number, number] =
        fitDraft.base === fitBaseKey ? fitDraft.value : [filters.fitMin ?? 0, filters.fitMax ?? 100];

    const [showAdvanced, setShowAdvanced] = useState(
        Boolean(
            filters.skillIds.length > 0 ||
                filters.fitMin !== null ||
                filters.fitMax !== null ||
                filters.potentialMin !== null ||
                filters.workScoreMin !== null ||
                filters.requiredMet ||
                filters.hasEvidence ||
                filters.hasPrevious ||
                filters.minGpa,
        ),
    );
    const [savingName, setSavingName] = useState("");
    const [showSaveInput, setShowSaveInput] = useState(false);

    const rawPresets = useSyncExternalStore(
        subscribeStorage,
        () => readRawStorage(storageKey),
        () => "",
    );

    const savedPresets = useMemo<SavedFilterPreset[]>(() => {
        if (!rawPresets) return [];
        try {
            const parsed = JSON.parse(rawPresets) as SavedFilterPreset[];
            return Array.isArray(parsed)
                ? parsed.filter((p) => p && typeof p.name === "string" && typeof p.query === "string")
                : [];
        } catch {
            return [];
        }
    }, [rawPresets]);

    const debounceRef = useRef<number | null>(null);

    const applyFilters = useCallback(
        (next: ApplicantsFilterState) => {
            const qs = buildQueryFromFilters(next);
            const str = qs.toString();
            router.replace(str ? `${pathname}?${str}` : pathname, { scroll: false });
        },
        [pathname, router],
    );

    const patchFilters = useCallback(
        (patch: Partial<ApplicantsFilterState>) => {
            applyFilters({ ...filters, ...patch });
        },
        [applyFilters, filters],
    );

    const handleSearchChange = (val: string) => {
        setSearchDraft({ base: filters.q, value: val });
        if (debounceRef.current) window.clearTimeout(debounceRef.current);
        debounceRef.current = window.setTimeout(() => {
            patchFilters({ q: val });
        }, 300);
    };

    const handleMinGpaChange = (val: string) => {
        setGpaDraft({ base: filters.minGpa, value: val });
        if (debounceRef.current) window.clearTimeout(debounceRef.current);
        debounceRef.current = window.setTimeout(() => {
            patchFilters({ minGpa: val });
        }, 350);
    };

    const toggleSkill = (skillId: string) => {
        const exists = filters.skillIds.includes(skillId);
        const nextSkills = exists ? filters.skillIds.filter((id) => id !== skillId) : [...filters.skillIds, skillId];
        patchFilters({ skillIds: nextSkills });
    };

    const hasAnyFilter =
        Boolean(filters.q) ||
        Boolean(filters.status) ||
        Boolean(filters.majorId) ||
        filters.skillIds.length > 0 ||
        Boolean(filters.minGpa) ||
        filters.fitMin !== null ||
        filters.fitMax !== null ||
        filters.potentialMin !== null ||
        filters.workScoreMin !== null ||
        filters.requiredMet ||
        filters.hasEvidence ||
        filters.hasPrevious ||
        filters.sort !== "applied";

    const isHighPotential = filters.potentialMin === 75;
    const isRequiredMet = filters.requiredMet;
    const isHighWorkScore = filters.workScoreMin === 8;

    const persistPresets = (next: SavedFilterPreset[]) => {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
        window.dispatchEvent(new Event(STORAGE_EVENT));
    };

    const handleSavePreset = () => {
        const trimmed = savingName.trim();
        if (!trimmed) return;
        const query = buildQueryFromFilters(filters).toString();
        if (!query) {
            toast.info("Hãy chọn ít nhất một điều kiện lọc hoặc sắp xếp trước khi lưu.");
            return;
        }
        const next: SavedFilterPreset[] = [
            ...savedPresets.filter((p) => p.name.toLowerCase() !== trimmed.toLowerCase()),
            { id: `${Date.now()}`, name: trimmed, query },
        ].slice(-8);
        persistPresets(next);
        setSavingName("");
        setShowSaveInput(false);
        toast.success(`Đã lưu bộ lọc "${trimmed}".`);
    };

    const handleDeletePreset = (id: string) => {
        persistPresets(savedPresets.filter((p) => p.id !== id));
    };

    return (
        <section aria-label="Bộ lọc và sắp xếp ứng viên" className="flex flex-col gap-3 rounded-xl bg-primary p-4 ring-1 ring-secondary">
            {/* Hàng 1: Tìm kiếm, trạng thái, ngành, sắp xếp, nút lọc nâng cao */}
            <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-56 flex-1">
                    <SearchLg
                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-quaternary"
                        aria-hidden="true"
                    />
                    <input
                        type="search"
                        value={searchText}
                        onChange={(e) => handleSearchChange(e.target.value)}
                        aria-label="Tìm ứng viên theo họ tên hoặc mã sinh viên"
                        placeholder="Tìm theo họ tên hoặc mã sinh viên…"
                        className="w-full rounded-lg border border-primary bg-primary py-2 pr-3 pl-9 text-sm text-primary placeholder:text-placeholder focus:border-brand focus:outline-none"
                    />
                </div>

                <select
                    aria-label="Lọc theo trạng thái"
                    value={filters.status}
                    onChange={(e) => patchFilters({ status: e.target.value })}
                    className="rounded-lg border border-primary bg-primary px-3 py-2 text-sm text-primary focus:border-brand focus:outline-none"
                >
                    <option value="">Tất cả trạng thái</option>
                    {Object.entries(APPLICATION_STATUS_LABEL).map(([key, info]) => (
                        <option key={key} value={key}>
                            {info.label}
                        </option>
                    ))}
                </select>

                <select
                    aria-label="Lọc theo ngành học"
                    value={filters.majorId}
                    onChange={(e) => patchFilters({ majorId: e.target.value })}
                    className="max-w-52 rounded-lg border border-primary bg-primary px-3 py-2 text-sm text-primary focus:border-brand focus:outline-none"
                >
                    <option value="">Tất cả ngành</option>
                    {majors.map((m) => (
                        <option key={m.id} value={m.id}>
                            {m.name}
                        </option>
                    ))}
                </select>

                <select
                    aria-label="Sắp xếp danh sách ứng viên"
                    value={filters.sort}
                    onChange={(e) => patchFilters({ sort: e.target.value as ApplicantSortKey })}
                    className="rounded-lg border border-primary bg-primary px-3 py-2 text-sm text-primary focus:border-brand focus:outline-none"
                >
                    <option value="applied">Sắp theo: Thời gian nộp đơn</option>
                    {aiEnabled && <option value="fit">Sắp theo: % phù hợp (AI gợi ý)</option>}
                    {aiEnabled && <option value="potential">Sắp theo: Điểm tiềm năng (AI gợi ý)</option>}
                    <option value="workScore">Sắp theo: Điểm bài làm</option>
                    {gpaFilterEnabled && <option value="gpa">Sắp theo: GPA</option>}
                </select>

                <Button
                    type="button"
                    color="secondary"
                    size="sm"
                    iconLeading={FilterLines}
                    onClick={() => setShowAdvanced((v) => !v)}
                >
                    {showAdvanced ? "Ẩn bộ lọc chi tiết" : "Bộ lọc chi tiết"}
                </Button>
            </div>

            {/* Hàng 2: Bộ lọc dựng sẵn & bộ lọc đã lưu */}
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-tertiary">Bộ lọc nhanh:</span>
                {aiEnabled && (
                    <button
                        type="button"
                        aria-pressed={isHighPotential}
                        onClick={() => patchFilters({ potentialMin: isHighPotential ? null : 75 })}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                            isHighPotential
                                ? "border-brand bg-brand-secondary text-brand-secondary"
                                : "border-secondary bg-primary text-secondary hover:bg-secondary"
                        }`}
                    >
                        Tiềm năng cao (≥ 75) · AI gợi ý
                    </button>
                )}
                {aiEnabled && (
                    <button
                        type="button"
                        aria-pressed={isRequiredMet}
                        onClick={() => patchFilters({ requiredMet: !isRequiredMet })}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                            isRequiredMet
                                ? "border-brand bg-brand-secondary text-brand-secondary"
                                : "border-secondary bg-primary text-secondary hover:bg-secondary"
                        }`}
                    >
                        Đủ kỹ năng bắt buộc
                    </button>
                )}
                <button
                    type="button"
                    aria-pressed={isHighWorkScore}
                    onClick={() => patchFilters({ workScoreMin: isHighWorkScore ? null : 8 })}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        isHighWorkScore
                            ? "border-brand bg-brand-secondary text-brand-secondary"
                            : "border-secondary bg-primary text-secondary hover:bg-secondary"
                    }`}
                >
                    Điểm bài làm cao (≥ 8,0)
                </button>

                {savedPresets.map((preset) => (
                    <span
                        key={preset.id}
                        className="inline-flex items-center gap-1 rounded-full border border-secondary bg-secondary/50 py-1 pr-1.5 pl-3 text-xs font-medium text-secondary"
                    >
                        <button
                            type="button"
                            onClick={() => router.replace(`${pathname}?${preset.query}`, { scroll: false })}
                            className="inline-flex items-center gap-1 hover:text-brand-secondary"
                        >
                            <BookmarkCheck className="size-3.5 text-brand-secondary" aria-hidden="true" />
                            {preset.name}
                        </button>
                        <button
                            type="button"
                            aria-label={`Xóa bộ lọc đã lưu ${preset.name}`}
                            onClick={() => handleDeletePreset(preset.id)}
                            className="rounded-full p-0.5 text-fg-quaternary hover:bg-secondary hover:text-primary"
                        >
                            <XClose className="size-3" aria-hidden="true" />
                        </button>
                    </span>
                ))}

                {hasAnyFilter && !showSaveInput && (
                    <Button
                        type="button"
                        color="tertiary"
                        size="sm"
                        iconLeading={Bookmark}
                        onClick={() => setShowSaveInput(true)}
                    >
                        Lưu bộ lọc
                    </Button>
                )}

                {showSaveInput && (
                    <div className="inline-flex items-center gap-1.5">
                        <input
                            type="text"
                            value={savingName}
                            onChange={(e) => setSavingName(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && handleSavePreset()}
                            placeholder="Tên bộ lọc…"
                            maxLength={40}
                            aria-label="Tên bộ lọc cần lưu"
                            className="w-36 rounded-lg border border-primary bg-primary px-2.5 py-1 text-xs text-primary placeholder:text-placeholder focus:border-brand focus:outline-none"
                        />
                        <Button type="button" color="secondary" size="sm" onClick={handleSavePreset}>
                            Lưu
                        </Button>
                        <Button type="button" color="tertiary" size="sm" onClick={() => setShowSaveInput(false)}>
                            Hủy
                        </Button>
                    </div>
                )}

                {hasAnyFilter && (
                    <Button
                        type="button"
                        color="link-gray"
                        size="sm"
                        iconLeading={XClose}
                        onClick={() => applyFilters(DEFAULT_FILTERS)}
                    >
                        Xóa bộ lọc
                    </Button>
                )}
            </div>

            {/* Hàng 3: Bộ lọc chi tiết (slider điểm AI hai đầu, GPA nếu bật, kỹ năng, checkbox điều kiện) */}
            {showAdvanced && (
                <div className="grid grid-cols-1 gap-4 border-t border-secondary pt-4 md:grid-cols-2 lg:grid-cols-3">
                    {aiEnabled && (
                        <div className="flex flex-col gap-2">
                            <div className="flex items-center justify-between text-xs">
                                <span className="font-medium text-secondary">Khoảng % phù hợp (AI gợi ý)</span>
                                <span className="tabular font-semibold text-primary">
                                    {fitRange[0]}% – {fitRange[1]}%
                                </span>
                            </div>
                            <Slider
                                aria-label="Khoảng điểm % phù hợp AI gợi ý"
                                minValue={0}
                                maxValue={100}
                                step={1}
                                value={fitRange}
                                onChange={(val) => {
                                    if (Array.isArray(val) && val.length === 2) {
                                        setFitDraft({ base: fitBaseKey, value: [val[0]!, val[1]!] });
                                    }
                                }}
                                onChangeEnd={(val) => {
                                    if (Array.isArray(val) && val.length === 2) {
                                        patchFilters({
                                            fitMin: val[0]! > 0 ? val[0]! : null,
                                            fitMax: val[1]! < 100 ? val[1]! : null,
                                        });
                                    }
                                }}
                                labelFormatter={(v) => `${v}%`}
                            />
                        </div>
                    )}

                    <div className="flex flex-col gap-2">
                        <span className="text-xs font-medium text-secondary">Điều kiện bổ sung</span>
                        <div className="flex flex-col gap-2">
                            {aiEnabled && (
                                <Checkbox
                                    size="sm"
                                    label="Đủ kỹ năng bắt buộc"
                                    isSelected={filters.requiredMet}
                                    onChange={(checked) => patchFilters({ requiredMet: checked })}
                                />
                            )}
                            <Checkbox
                                size="sm"
                                label="Có bằng chứng năng lực (dự án / link)"
                                isSelected={filters.hasEvidence}
                                onChange={(checked) => patchFilters({ hasEvidence: checked })}
                            />
                            <Checkbox
                                size="sm"
                                label="Có kết quả bài làm trước (đã chia sẻ)"
                                isSelected={filters.hasPrevious}
                                onChange={(checked) => patchFilters({ hasPrevious: checked })}
                            />
                        </div>
                    </div>

                    <div className="flex flex-col gap-3">
                        {gpaFilterEnabled && (
                            <div className="flex flex-col gap-1">
                                <label htmlFor="min-gpa-filter" className="text-xs font-medium text-secondary">
                                    GPA tối thiểu (thang 4,0)
                                </label>
                                <input
                                    id="min-gpa-filter"
                                    type="number"
                                    min={0}
                                    max={4}
                                    step={0.1}
                                    value={minGpaText}
                                    onChange={(e) => handleMinGpaChange(e.target.value)}
                                    placeholder="Ví dụ: 3.0"
                                    className="w-40 rounded-lg border border-primary bg-primary px-3 py-1.5 text-sm text-primary placeholder:text-placeholder focus:border-brand focus:outline-none"
                                />
                            </div>
                        )}

                        {skills.length > 0 && (
                            <div className="flex flex-col gap-1.5">
                                <span className="text-xs font-medium text-secondary">
                                    Kỹ năng ({filters.skillIds.length > 0 ? `đang chọn ${filters.skillIds.length}` : "tất cả"})
                                </span>
                                <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                                    {skills.map((sk) => {
                                        const active = filters.skillIds.includes(sk.id);
                                        return (
                                            <button
                                                key={sk.id}
                                                type="button"
                                                aria-pressed={active}
                                                onClick={() => toggleSkill(sk.id)}
                                                className={`rounded-md border px-2 py-0.5 text-xs font-medium transition ${
                                                    active
                                                        ? "border-brand bg-brand-secondary text-brand-secondary"
                                                        : "border-secondary bg-primary text-secondary hover:bg-secondary"
                                                }`}
                                            >
                                                {sk.name}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </section>
    );
}
