"use client";

import { useEffect, useState, type FormEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bookmark, SearchLg, XClose } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Input, InputBase } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";

export type FilterField =
    | { type: "search"; name: string; label: string; placeholder?: string }
    | { type: "select"; name: string; label: string; options: { label: string; value: string }[] }
    | { type: "date-range"; name: string; label: string }
    | { type: "number-range"; name: string; label: string; min?: number; max?: number; step?: number };

export interface FilterBarProps {
    fields: FilterField[];
    /** Khóa localStorage để lưu/áp dụng bộ lọc; bỏ trống thì ẩn nút lưu. */
    saveKey?: string;
}

/** Khoảng giá trị dùng hai tham số URL: `<name>From`/`<name>To` (ngày) và `<name>Min`/`<name>Max` (số). */
const RANGE_SUFFIX = { "date-range": ["From", "To"], "number-range": ["Min", "Max"] } as const;

function fieldParamNames(f: FilterField): string[] {
    return f.type === "date-range" || f.type === "number-range" ? RANGE_SUFFIX[f.type].map((s) => `${f.name}${s}`) : [f.name];
}

export function FilterBar({ fields, saveKey }: FilterBarProps) {
    const router = useRouter();
    const pathname = usePathname();
    const params = useSearchParams();
    const [saved, setSaved] = useState<string | null>(null);
    const [pending, setPending] = useState(false);
    const storageKey = saveKey ? `jobconnect:filter:${saveKey}` : null;

    useEffect(() => {
        if (storageKey) setSaved(window.localStorage.getItem(storageKey));
    }, [storageKey]);

    // Đổi URL xong thì ngừng trạng thái loading.
    const urlKey = params.toString();
    useEffect(() => setPending(false), [urlKey]);

    const names = fields.flatMap(fieldParamNames);

    const go = (qs: URLSearchParams) => {
        // Đổi bộ lọc thì bỏ cursor cũ để không lệch trang.
        qs.delete("cursor");
        setPending(true);
        router.push(qs.size > 0 ? `${pathname}?${qs}` : pathname);
    };

    const buildFromForm = (form: HTMLFormElement): URLSearchParams => {
        const data = new FormData(form);
        const qs = new URLSearchParams(params.toString());
        for (const n of names) qs.delete(n);
        for (const n of names) {
            const v = data.get(n);
            if (typeof v === "string" && v.trim() !== "") qs.set(n, v.trim());
        }
        return qs;
    };

    const onSubmit = (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        go(buildFromForm(e.currentTarget));
    };

    const hasFilter = names.some((n) => params.has(n));
    const clear = () => {
        const qs = new URLSearchParams(params.toString());
        for (const n of names) qs.delete(n);
        go(qs);
    };

    const save = (form: HTMLFormElement | null) => {
        if (!storageKey || !form) return;
        const qs = buildFromForm(form);
        const own = new URLSearchParams();
        for (const n of names) if (qs.has(n)) own.set(n, qs.get(n)!);
        window.localStorage.setItem(storageKey, own.toString());
        setSaved(own.toString());
    };

    const applySaved = () => {
        if (!saved) return;
        const qs = new URLSearchParams(params.toString());
        for (const n of names) qs.delete(n);
        new URLSearchParams(saved).forEach((v, k) => qs.set(k, v));
        go(qs);
    };

    return (
        <form method="get" role="search" aria-label="Bộ lọc" onSubmit={onSubmit} key={urlKey} className="flex flex-col gap-4 rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {fields.map((f) => {
                    if (f.type === "search")
                        return <Input key={f.name} name={f.name} label={f.label} placeholder={f.placeholder ?? "Nhập từ khóa"} icon={SearchLg} defaultValue={params.get(f.name) ?? ""} />;
                    if (f.type === "select")
                        return <NativeSelect key={f.name} name={f.name} label={f.label} defaultValue={params.get(f.name) ?? ""} options={[{ label: "Tất cả", value: "" }, ...f.options]} />;
                    if (f.type === "date-range")
                        return (
                            <fieldset key={f.name} className="grid grid-cols-2 gap-2 sm:col-span-2 xl:col-span-1">
                                <legend className="mb-1.5 text-sm font-medium text-secondary">{f.label}</legend>
                                <Input name={`${f.name}From`} type="date" aria-label={`${f.label}: từ ngày`} defaultValue={params.get(`${f.name}From`) ?? ""} />
                                <Input name={`${f.name}To`} type="date" aria-label={`${f.label}: đến ngày`} defaultValue={params.get(`${f.name}To`) ?? ""} />
                            </fieldset>
                        );
                    return (
                        <fieldset key={f.name} className="grid grid-cols-2 gap-2">
                            <legend className="mb-1.5 text-sm font-medium text-secondary">{f.label}</legend>
                            <InputBase name={`${f.name}Min`} type="number" inputMode="decimal" min={f.min} max={f.max} step={f.step} placeholder="Từ" aria-label={`${f.label}: tối thiểu`} defaultValue={params.get(`${f.name}Min`) ?? ""} />
                            <InputBase name={`${f.name}Max`} type="number" inputMode="decimal" min={f.min} max={f.max} step={f.step} placeholder="Đến" aria-label={`${f.label}: tối đa`} defaultValue={params.get(`${f.name}Max`) ?? ""} />
                        </fieldset>
                    );
                })}
            </div>
            <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" size="md" isLoading={pending}>
                    Áp dụng
                </Button>
                {hasFilter && (
                    <Button color="tertiary" size="md" iconLeading={XClose} onClick={clear} isDisabled={pending}>
                        Xóa bộ lọc
                    </Button>
                )}
                {storageKey && (
                    <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
                        <Button color="secondary" size="md" iconLeading={Bookmark} onClick={(e) => save((e.target as HTMLElement).closest("form"))}>
                            Lưu bộ lọc
                        </Button>
                        {saved && (
                            <Button color="tertiary" size="md" onClick={applySaved}>
                                Dùng bộ lọc đã lưu
                            </Button>
                        )}
                    </div>
                )}
            </div>
        </form>
    );
}
