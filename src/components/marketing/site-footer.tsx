import Link from "next/link";
import { brand } from "@/config/brand";
import type { SiteHeaderActor } from "./site-header";
import { ROLE_LABEL } from "@/modules/common/labels";

export interface SiteFooterProps {
    actor: SiteHeaderActor | null;
    hasLogo?: boolean;
}

export function SiteFooter({ actor, hasLogo = false }: SiteFooterProps) {
    const year = new Date().getFullYear();

    return (
        <footer className="border-t border-secondary bg-secondary_subtle">
            <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
                    <div className="flex flex-col gap-3 md:col-span-6">
                        <Link
                            href="/"
                            className="flex w-fit items-center gap-2.5 rounded-md outline-brand focus-visible:outline-2 focus-visible:outline-offset-2"
                        >
                            {hasLogo ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={brand.logoPath} alt={brand.name} className="h-7 w-auto" />
                            ) : (
                                <span className="flex size-7 items-center justify-center rounded-lg bg-brand-solid text-xs font-bold text-white">
                                    JC
                                </span>
                            )}
                            <span className="text-base font-semibold tracking-tight text-primary">{brand.short}</span>
                        </Link>
                        <p className="max-w-md text-sm leading-6 text-tertiary">
                            Nền tảng kết nối sinh viên PTIT với doanh nghiệp thông qua bài toán thực tế, tiêu chí chấm minh bạch và quy trình bảo trợ bởi nhà trường.
                        </p>
                    </div>

                    <div className="flex flex-col gap-3 md:col-span-3">
                        <h2 className="text-xs font-semibold tracking-wider text-tertiary uppercase">Khám phá</h2>
                        <ul className="flex flex-col gap-2 text-sm">
                            <li>
                                <Link href="/" className="text-secondary transition hover:text-brand-secondary">
                                    Trang chủ
                                </Link>
                            </li>
                            <li>
                                <Link href="/challenges" className="text-secondary transition hover:text-brand-secondary">
                                    Danh sách bài toán
                                </Link>
                            </li>
                            <li>
                                <Link href="/companies" className="text-secondary transition hover:text-brand-secondary">
                                    Doanh nghiệp đã xác minh
                                </Link>
                            </li>
                        </ul>
                    </div>

                    <div className="flex flex-col gap-3 md:col-span-3">
                        <h2 className="text-xs font-semibold tracking-wider text-tertiary uppercase">Tài khoản</h2>
                        <ul className="flex flex-col gap-2 text-sm">
                            {actor ? (
                                <li>
                                    <Link href={actor.dashboardHref} className="text-secondary transition hover:text-brand-secondary">
                                        Không gian {ROLE_LABEL[actor.role].toLowerCase()}
                                    </Link>
                                </li>
                            ) : (
                                <>
                                    <li>
                                        <Link href="/login" className="text-secondary transition hover:text-brand-secondary">
                                            Đăng nhập
                                        </Link>
                                    </li>
                                    <li>
                                        <Link href="/register" className="text-secondary transition hover:text-brand-secondary">
                                            Đăng ký tài khoản
                                        </Link>
                                    </li>
                                </>
                            )}
                        </ul>
                    </div>
                </div>

                <div className="mt-8 flex flex-col justify-between gap-3 border-t border-secondary pt-6 text-xs text-tertiary sm:flex-row sm:items-center">
                    <p>{brand.disclaimer}</p>
                    <p className="tabular shrink-0">© {year} {brand.name}</p>
                </div>
            </div>
        </footer>
    );
}
