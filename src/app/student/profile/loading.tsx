import { cx } from "@/utils/cx";

function Bone({ className }: { className?: string }) {
    return <div aria-hidden="true" className={cx("animate-pulse rounded-md bg-tertiary motion-reduce:animate-none", className)} />;
}

export default function StudentProfileLoading() {
    return (
        <div role="status" aria-busy="true" aria-label="Đang tải hồ sơ sinh viên" className="flex flex-col gap-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div className="flex flex-col gap-2">
                    <Bone className="h-8 w-56 max-w-full" />
                    <Bone className="h-4 w-80 max-w-full" />
                </div>
                <Bone className="h-10 w-52" />
            </div>

            <div className="flex flex-col gap-3 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                <div className="flex items-center justify-between gap-3">
                    <Bone className="h-5 w-44" />
                    <Bone className="h-5 w-14" />
                </div>
                <Bone className="h-2 w-full rounded-full" />
                <div className="flex flex-wrap gap-2">
                    <Bone className="h-7 w-40 rounded-lg" />
                    <Bone className="h-7 w-48 rounded-lg" />
                    <Bone className="h-7 w-36 rounded-lg" />
                </div>
            </div>

            <div className="flex gap-4 border-b border-secondary pb-3">
                <Bone className="h-6 w-32" />
                <Bone className="h-6 w-24" />
                <Bone className="h-6 w-36" />
                <Bone className="h-6 w-20" />
            </div>

            <div className="flex flex-col gap-6 rounded-xl bg-primary p-6 shadow-xs ring-1 ring-secondary">
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-[18rem_1fr]">
                    <div className="flex flex-col gap-2">
                        <Bone className="h-5 w-36" />
                        <Bone className="h-4 w-56 max-w-full" />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Bone className="h-16 w-full" />
                        <Bone className="h-16 w-full" />
                        <Bone className="h-16 w-full sm:col-span-2" />
                    </div>
                </div>
            </div>
        </div>
    );
}
