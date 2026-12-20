"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ErrorState } from "@/components/shared/error-state";

export interface HomeErrorFallbackProps {
    message: string;
}

export function HomeErrorFallback({ message }: HomeErrorFallbackProps) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();

    return (
        <section className="border-b border-secondary bg-primary py-12">
            <div className="mx-auto max-w-container px-4 sm:px-6 lg:px-8">
                <div className="rounded-2xl border border-error_subtle bg-primary">
                    <ErrorState
                        title="Không tải được dữ liệu trực tiếp"
                        message={message}
                        isRetrying={isPending}
                        onRetry={() => startTransition(() => router.refresh())}
                    />
                </div>
            </div>
        </section>
    );
}

export function HomeContentSkeleton() {
    return (
        <div aria-busy="true" aria-label="Đang tải danh sách bài toán và doanh nghiệp">
            <section className="border-b border-secondary bg-primary py-16 sm:py-20">
                <div className="mx-auto max-w-container px-4 sm:px-6 lg:px-8">
                    <div className="h-8 w-64 animate-pulse rounded-md bg-tertiary" />
                    <div className="mt-2 h-4 w-96 max-w-full animate-pulse rounded-md bg-tertiary" />
                    <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                        {Array.from({ length: 3 }).map((_, idx) => (
                            <div key={idx} className="h-56 animate-pulse rounded-2xl border border-secondary bg-secondary" />
                        ))}
                    </div>
                </div>
            </section>
            <section className="border-b border-secondary bg-secondary py-16 sm:py-20">
                <div className="mx-auto max-w-container px-4 sm:px-6 lg:px-8">
                    <div className="h-8 w-56 animate-pulse rounded-md bg-tertiary" />
                    <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {Array.from({ length: 3 }).map((_, idx) => (
                            <div key={idx} className="h-40 animate-pulse rounded-2xl border border-secondary bg-primary" />
                        ))}
                    </div>
                </div>
            </section>
        </div>
    );
}
