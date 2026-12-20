"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, Power01 } from "@untitledui/icons";
import { BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useToast } from "@/components/shared/toast";
import { apiFetch } from "@/components/shared/use-api";

/** Công tắc bật/tắt toàn bộ AI gợi ý; tắt thì cần xác nhận và có giải thích hậu quả. */
export function AiToggle({ enabled }: { enabled: boolean }) {
    const router = useRouter();
    const toast = useToast();
    const [open, setOpen] = useState(false);

    const apply = async () => {
        await apiFetch("/api/v1/school/ai/enabled", { method: "PATCH", body: { enabled: !enabled } });
        toast.success(enabled ? "Đã tắt toàn bộ AI gợi ý." : "Đã bật lại AI gợi ý.");
        router.refresh();
    };

    return (
        <div className="flex flex-wrap items-center gap-3">
            {enabled ? (
                <BadgeWithIcon color="success" size="md" iconLeading={CheckCircle}>
                    AI gợi ý đang bật
                </BadgeWithIcon>
            ) : (
                <BadgeWithIcon color="gray" size="md" iconLeading={Power01}>
                    AI gợi ý đang tắt
                </BadgeWithIcon>
            )}
            <Button color={enabled ? "secondary-destructive" : "primary"} size="md" iconLeading={Power01} onClick={() => setOpen(true)}>
                {enabled ? "Tắt toàn bộ AI" : "Bật lại AI"}
            </Button>
            <ConfirmDialog
                isOpen={open}
                onOpenChange={setOpen}
                destructive={enabled}
                title={enabled ? "Tắt toàn bộ AI gợi ý?" : "Bật lại AI gợi ý?"}
                description={
                    enabled
                        ? "Hệ thống sẽ ngừng tính điểm AI mới trên toàn trường. Hệ thống vẫn chạy đủ luồng: sinh viên vẫn ứng tuyển, doanh nghiệp vẫn lọc và chấm bài, nhà trường vẫn duyệt như bình thường. Điểm AI đã tính trước đó được giữ nguyên. Bạn có thể bật lại bất cứ lúc nào."
                        : "Hệ thống sẽ tính điểm AI gợi ý trở lại cho các hồ sơ mới theo phiên bản thuật toán hiện tại."
                }
                confirmLabel={enabled ? "Tắt AI" : "Bật AI"}
                onConfirm={apply}
            />
        </div>
    );
}
