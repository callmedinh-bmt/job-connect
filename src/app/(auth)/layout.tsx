import type { ReactNode } from "react";
import Link from "next/link";
import { Link03 } from "@untitledui/icons";
import { AuthBackdrop } from "@/components/auth/auth-backdrop";
import { brand } from "@/config/brand";

export default function AuthLayout({ children }: { children: ReactNode }) {
    return (
        <div className="grid min-h-dvh grid-cols-1 bg-primary lg:grid-cols-2">
            <div className="flex flex-col justify-between px-4 py-6 sm:px-8 lg:px-12">
                <header className="flex items-center justify-between">
                    <Link
                        href="/"
                        className="inline-flex items-center gap-2.5 rounded-lg outline-brand focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                        <span className="flex size-9 items-center justify-center rounded-lg bg-brand-solid text-white">
                            <Link03 className="size-5" aria-hidden="true" />
                        </span>
                        <span className="text-lg font-semibold text-primary">{brand.short}</span>
                    </Link>
                </header>

                <main id="main" tabIndex={-1} className="mx-auto my-8 w-full max-w-md outline-hidden">
                    {children}
                </main>

                <footer className="text-center text-xs text-quaternary lg:text-left">
                    {brand.disclaimer}
                </footer>
            </div>

            <div
                id="auth-visual"
                aria-hidden="true"
                className="relative hidden overflow-hidden border-l border-secondary bg-gradient-to-br from-brand-50 via-primary to-brand-100 lg:flex lg:flex-col lg:justify-between lg:p-12 dark:from-brand-950 dark:via-primary dark:to-brand-900"
            >
                <AuthBackdrop />
                <div className="relative z-10 max-w-md">
                    <p className="text-display-xs font-semibold text-primary">
                        Kết nối sinh viên PTIT với doanh nghiệp qua bài toán thực tế
                    </p>
                    <p className="mt-3 text-md text-secondary">
                        Ứng tuyển bằng năng lực giải quyết vấn đề, tiêu chí chấm minh bạch và lộ trình theo dõi rõ ràng.
                    </p>
                </div>

                <div className="relative z-10 grid grid-cols-3 gap-4 border-t border-secondary pt-6">
                    <div>
                        <p className="text-sm font-semibold text-primary">Sinh viên</p>
                        <p className="mt-1 text-xs text-tertiary">Chọn bài toán phù hợp, nộp sản phẩm và nhận nhận xét chi tiết.</p>
                    </div>
                    <div>
                        <p className="text-sm font-semibold text-primary">Doanh nghiệp</p>
                        <p className="mt-1 text-xs text-tertiary">Đánh giá ứng viên qua bài làm thật thay vì chỉ đọc CV.</p>
                    </div>
                    <div>
                        <p className="text-sm font-semibold text-primary">Nhà trường</p>
                        <p className="mt-1 text-xs text-tertiary">Kiểm duyệt đề bài, giám sát hạn và bảo vệ quyền lợi sinh viên.</p>
                    </div>
                </div>
            </div>
        </div>
    );
}
