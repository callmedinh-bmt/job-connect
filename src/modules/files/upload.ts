import path from "node:path";
import { fileTypeFromBuffer } from "file-type";
import { AppError } from "../common/errors";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

export type AllowedExt = "pdf" | "docx" | "doc" | "zip" | "png" | "jpg" | "txt" | "md";

export interface VerifiedUploadFile {
    ext: AllowedExt;
    mime: string;
    safeOriginalName: string;
    size: number;
}

const BINARY_TYPE_MAP: Record<string, { ext: AllowedExt; mime: string }> = {
    pdf: { ext: "pdf", mime: "application/pdf" },
    docx: { ext: "docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
    zip: { ext: "zip", mime: "application/zip" },
    png: { ext: "png", mime: "image/png" },
    jpg: { ext: "jpg", mime: "image/jpeg" },
};

export function sanitizeOriginalName(raw: string, fallbackExt: string): string {
    const base = path.basename(raw || "").replace(/[\u0000-\u001f<>:"/\\|?*]+/g, "_").replace(/\.\.+/g, ".").trim();
    const cleaned = base.slice(0, 200);
    return cleaned.length > 0 ? cleaned : `file.${fallbackExt}`;
}

/** Kiểm tra buffer văn bản thuần (UTF-8 hợp lệ, không chứa byte NUL hoặc byte điều khiển nhị phân). */
function isCleanUtf8Text(buf: Buffer): boolean {
    for (let i = 0; i < buf.length; i++) {
        const b = buf[i]!;
        if (b === 0) return false;
        if (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d) return false;
    }
    try {
        new TextDecoder("utf-8", { fatal: true }).decode(buf);
        return true;
    } catch {
        return false;
    }
}

/**
 * Kiểm tra kích thước (tối đa 20 MB) và loại tệp thực tế dựa trên nội dung (magic bytes qua file-type),
 * chỉ chấp nhận: pdf, docx, doc, zip, png, jpg, txt, md.
 */
export async function validateUploadFile(file: Buffer, originalName: string): Promise<VerifiedUploadFile> {
    if (!Buffer.isBuffer(file) || file.length === 0) {
        throw new AppError("VALIDATION", "Tệp tải lên không được rỗng");
    }
    if (file.length > MAX_UPLOAD_BYTES) {
        throw new AppError("VALIDATION", "Kích thước tệp vượt quá giới hạn tối đa 20 MB");
    }

    const origExt = path.extname(originalName || "").toLowerCase().replace(/^\./, "");
    const detected = await fileTypeFromBuffer(file);

    if (detected) {
        if (detected.ext === "cfb") {
            if (origExt === "doc") {
                return {
                    ext: "doc",
                    mime: "application/msword",
                    safeOriginalName: sanitizeOriginalName(originalName, "doc"),
                    size: file.length,
                };
            }
            throw new AppError("VALIDATION", "Định dạng tệp không được hỗ trợ");
        }
        const mapped = BINARY_TYPE_MAP[detected.ext];
        if (!mapped) {
            throw new AppError("VALIDATION", "Loại tệp không được phép tải lên");
        }
        // Chặn trường hợp file nhị phân (ví dụ PNG/ZIP) giả danh là văn bản .txt/.md
        if (origExt === "txt" || origExt === "md") {
            throw new AppError("VALIDATION", "Nội dung tệp không khớp với phần mở rộng văn bản");
        }
        // Nếu file là OOXML .docx được nhận diện là zip ở mức tối thiểu, vẫn giữ mime zip hoặc docx an toàn
        return {
            ext: mapped.ext,
            mime: mapped.mime,
            safeOriginalName: sanitizeOriginalName(originalName, mapped.ext),
            size: file.length,
        };
    }

    if (origExt === "txt" || origExt === "md") {
        if (!isCleanUtf8Text(file)) {
            throw new AppError("VALIDATION", "Tệp văn bản chứa dữ liệu nhị phân hoặc mã hóa không hợp lệ");
        }
        const ext = origExt as "txt" | "md";
        const mime = ext === "md" ? "text/markdown; charset=utf-8" : "text/plain; charset=utf-8";
        return {
            ext,
            mime,
            safeOriginalName: sanitizeOriginalName(originalName, ext),
            size: file.length,
        };
    }

    throw new AppError("VALIDATION", "Không nhận diện được định dạng tệp hợp lệ");
}
