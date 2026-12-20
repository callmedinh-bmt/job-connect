import { CardSkeleton, TableSkeleton } from "@/components/shared/skeletons";

export default function ApplicantsLoading() {
    return (
        <div role="status" aria-busy="true" aria-label="Đang tải danh sách ứng viên" className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
                <div className="h-4 w-36 animate-pulse rounded-md bg-tertiary motion-reduce:animate-none" />
                <div className="h-8 w-80 max-w-full animate-pulse rounded-md bg-tertiary motion-reduce:animate-none" />
                <div className="h-4 w-96 max-w-full animate-pulse rounded-md bg-tertiary motion-reduce:animate-none" />
            </div>
            <CardSkeleton className="h-52" />
            <CardSkeleton className="h-28" />
            <TableSkeleton rows={8} columns={8} />
        </div>
    );
}
