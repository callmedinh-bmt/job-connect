export default function ChallengeDetailLoading() {
    return (
        <div role="status" aria-busy="true" aria-label="Đang tải chi tiết bài toán" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-6">
                <div className="h-4 w-48 animate-pulse rounded bg-tertiary motion-reduce:animate-none" />

                <div className="flex flex-col gap-3 rounded-xl border border-secondary bg-primary p-6">
                    <div className="h-5 w-44 animate-pulse rounded bg-tertiary motion-reduce:animate-none" />
                    <div className="h-8 w-2/3 animate-pulse rounded bg-tertiary motion-reduce:animate-none" />
                    <div className="h-4 w-full animate-pulse rounded bg-tertiary motion-reduce:animate-none" />
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <div className="flex flex-col gap-5 lg:col-span-8">
                        <div className="h-64 animate-pulse rounded-xl bg-tertiary motion-reduce:animate-none" />
                        <div className="h-48 animate-pulse rounded-xl bg-tertiary motion-reduce:animate-none" />
                    </div>
                    <div className="flex flex-col gap-5 lg:col-span-4">
                        <div className="h-56 animate-pulse rounded-xl bg-tertiary motion-reduce:animate-none" />
                        <div className="h-64 animate-pulse rounded-xl bg-tertiary motion-reduce:animate-none" />
                    </div>
                </div>
            </div>
        </div>
    );
}
