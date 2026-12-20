import { z } from "zod";
import { route } from "@/lib/api";
import { SUBMISSION_FILE_KIND } from "@/modules/common/enums";
import { AppError } from "@/modules/common/errors";
import { saveUpload } from "@/modules/files/service";
import { MAX_UPLOAD_BYTES } from "@/modules/files/upload";

const kindSchema = z.enum(["cv", "challenge-attachment", "submission", "license"]);
const submissionKindSchema = z.enum(SUBMISSION_FILE_KIND);

export const POST = route(
    { status: 201 },
    async ({ actor, req }) => {
        const form = await req.formData().catch(() => {
            throw new AppError("VALIDATION", "Dữ liệu tải lên phải là multipart/form-data");
        });

        const rawKind = form.get("kind");
        const parsedKind = kindSchema.safeParse(rawKind);
        if (!parsedKind.success) {
            throw new AppError("VALIDATION", "Loại tệp tải lên (kind) không hợp lệ", {
                kind: "Chỉ nhận cv, challenge-attachment, submission hoặc license",
            });
        }

        const file = form.get("file");
        if (!(file instanceof File)) {
            throw new AppError("VALIDATION", "Thiếu tệp tải lên", { file: "Bắt buộc chọn tệp" });
        }
        if (file.size > MAX_UPLOAD_BYTES) {
            throw new AppError("VALIDATION", "Kích thước tệp vượt quá giới hạn tối đa 20 MB");
        }

        const rawParentId = form.get("parentId");
        const parentId = typeof rawParentId === "string" && rawParentId.trim() ? rawParentId.trim() : undefined;
        const rawLabel = form.get("label");
        const label = typeof rawLabel === "string" && rawLabel.trim() ? rawLabel.trim() : undefined;
        const rawSubKind = form.get("submissionKind");
        const submissionFileKind =
            typeof rawSubKind === "string" && submissionKindSchema.safeParse(rawSubKind).success
                ? (rawSubKind as (typeof SUBMISSION_FILE_KIND)[number])
                : undefined;

        const buffer = Buffer.from(await file.arrayBuffer());
        return saveUpload(actor, {
            kind: parsedKind.data,
            parentId,
            file: buffer,
            originalName: file.name,
            declaredMime: file.type,
            label,
            submissionFileKind,
        });
    },
);
