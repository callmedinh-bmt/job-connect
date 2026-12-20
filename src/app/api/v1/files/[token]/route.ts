import { route } from "@/lib/api";
import { getStorage, verifyFileToken } from "@/lib/storage";
import { AppError } from "@/modules/common/errors";

function asciiFallbackName(name: string): string {
    return name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_") || "download";
}

export const GET = route(
    { public: true },
    async ({ params }) => {
        const token = params.token ?? "";
        const verified = verifyFileToken(process.env.FILE_SIGN_SECRET ?? "", token);
        if (!verified) {
            throw new AppError("FORBIDDEN", "Đường dẫn tải tệp không hợp lệ hoặc đã hết hạn");
        }

        const obj = await getStorage().get(verified.key);
        if (!obj) {
            throw new AppError("NOT_FOUND", "Không tìm thấy tệp");
        }

        const fallback = asciiFallbackName(verified.fileName);
        const encoded = encodeURIComponent(verified.fileName);

        return new Response(obj.stream, {
            status: 200,
            headers: {
                "Content-Type": "application/octet-stream",
                "Content-Disposition": `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`,
                "Content-Length": String(obj.size),
                "Cache-Control": "private, no-store",
                "X-Content-Type-Options": "nosniff",
            },
        });
    },
);
