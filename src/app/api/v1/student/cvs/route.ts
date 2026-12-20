import { route } from "@/lib/api";
import { AppError } from "@/modules/common/errors";
import { MAX_UPLOAD_BYTES } from "@/modules/files/upload";
import { createCv, listCvs } from "@/modules/student/service";

export const GET = route(
    { roles: ["STUDENT"] },
    async ({ actor }) => listCvs(actor),
);

export const POST = route(
    { roles: ["STUDENT"], status: 201 },
    async ({ actor, req }) => {
        const form = await req.formData().catch(() => {
            throw new AppError("VALIDATION", "Dữ liệu tải lên phải là multipart/form-data");
        });
        const file = form.get("file");
        if (!(file instanceof File)) {
            throw new AppError("VALIDATION", "Thiếu tệp CV", { file: "Bắt buộc chọn tệp" });
        }
        if (file.size > MAX_UPLOAD_BYTES) {
            throw new AppError("VALIDATION", "Kích thước tệp vượt quá giới hạn tối đa 20 MB");
        }
        const label = typeof form.get("label") === "string" ? (form.get("label") as string) : undefined;
        const buffer = Buffer.from(await file.arrayBuffer());
        return createCv(actor, buffer, file.name, label);
    },
);
