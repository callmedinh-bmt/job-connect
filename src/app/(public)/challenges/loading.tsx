export default function ChallengesLoading() {
    return (
        <div role="status" aria-busy="true" aria-label="Đang tải danh sách bài toán" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-6">
                <div className="flex flex-col gap-2">
                    <div className="h-8 w-64 animate-pulse rounded-md bg-tertiary motion-reduce:animate-none" />
                    <div className="h-4 w-96 max-w-full animate-pulse rounded-md bg-tertiary motion-reduce:animate-none" />
                </div>

                <div className="h-24 w-full animate-pulse rounded-xl bg-tertiary motion-reduce:animate-none" />

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    {Array.from({ length: 6 }, (_, i) => (
                        <div key={i} className="flex flex-col gap-3 rounded-xl border border-secondary bg-primary p-5">
                            <div className="h-4 w-40 animate-pulse rounded bg-tertiary motion-reduce:animate-none" />
                            <div className="h-6 w-3/4 animate-pulse rounded bg-tertiary motion-reduce:animate-none" />
                            <div className="h-10 w-full animate-pulse rounded bg-tertiary motion-reduce:animate-none" />
                            <div className="flex gap-2">
                                <div className="h-5 w-16 animate-pulse rounded bg-tertiary motion-reduce:animate-none" />
                                <div className="h-5 w-20 animate-pulse rounded bg-tertiary motion-reduce:animate-none" />
                                <div className="h-5 w-14 animate-pulse rounded bg-tertiary motion-reduce:animate-none" />
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
