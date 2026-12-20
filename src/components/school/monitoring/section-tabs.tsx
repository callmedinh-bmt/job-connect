import Link from "next/link";
import { cx } from "@/utils/cx";

export interface SectionTab {
    id: string;
    label: string;
}

export interface SectionTabsProps {
    tabs: SectionTab[];
    active: string;
    basePath: string;
    /** Tên tham số URL giữ tab đang chọn. */
    param?: string;
    label: string;
}

/** Tab điều hướng theo URL (đổi tab thì bỏ bộ lọc cũ), dùng được cả khi chưa tải JavaScript. */
export function SectionTabs({ tabs, active, basePath, param = "view", label }: SectionTabsProps) {
    return (
        <nav aria-label={label} className="-mx-1 overflow-x-auto px-1">
            <ul className="flex min-w-max gap-1 border-b border-secondary">
                {tabs.map((t) => {
                    const isActive = t.id === active;
                    return (
                        <li key={t.id}>
                            <Link
                                href={`${basePath}?${param}=${t.id}`}
                                aria-current={isActive ? "page" : undefined}
                                className={cx(
                                    "-mb-px block border-b-2 px-3 py-2.5 text-sm font-semibold whitespace-nowrap outline-brand transition duration-100 ease-linear focus-visible:outline-2 focus-visible:outline-offset-2",
                                    isActive ? "border-brand text-brand-secondary" : "border-transparent text-tertiary hover:text-secondary",
                                )}
                            >
                                {t.label}
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
}
