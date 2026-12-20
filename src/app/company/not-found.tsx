import { ArrowLeft } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { EmptyState } from "@/components/shared/empty-state";

export default function CompanyNotFound() {
    return (
        <EmptyState
            title="Không tìm thấy trang"
            description="Trang bạn đang tìm không tồn tại hoặc đã được di chuyển."
            action={
                <Button href="/company" color="secondary" size="md" iconLeading={<ArrowLeft data-icon className="size-4" />}>
                    Về tổng quan doanh nghiệp
                </Button>
            }
        />
    );
}
