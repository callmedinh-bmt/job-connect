"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { ChevronDown } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";

export interface CursorPaginationProps {
    /** Con trỏ của trang kế tiếp; null nghĩa là đã hết dữ liệu. */
    nextCursor: string | null;
    shown?: number;
}

/** "Tải thêm" dạng liên kết `?cursor=...`, giữ nguyên các bộ lọc khác trên URL. */
export function CursorPagination({ nextCursor, shown }: CursorPaginationProps) {
    const pathname = usePathname();
    const params = useSearchParams();

    if (!nextCursor) {
        return shown !== undefined ? <p className="py-4 text-center text-sm text-tertiary">Đã hiển thị hết {shown} kết quả.</p> : null;
    }

    const qs = new URLSearchParams(params.toString());
    qs.set("cursor", nextCursor);

    return (
        <nav aria-label="Phân trang" className="flex justify-center py-4">
            <Button href={`${pathname}?${qs}`} routerOptions={{ scroll: false }} color="secondary" size="md" iconTrailing={ChevronDown}>
                Tải thêm
            </Button>
        </nav>
    );
}
