import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { moduleLogger } from "@/lib/logger";
import type { JobMap } from "@/lib/queue/jobs";
import { loadActor } from "@/lib/session";
import { getStorage } from "@/lib/storage";
import { AppError } from "@/modules/common/errors";
import { notify, withTx } from "@/modules/common/tx";
import { buildWorkbook, EXPORT_KINDS, type ExportKind } from "@/modules/report/export";

const log = moduleLogger("worker:export");
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function markExportFailed(exportId: string, message: string): Promise<void> {
    await db
        .update(schema.exportJobs)
        .set({ status: "FAILED", error: message.slice(0, 500), updatedAt: new Date() })
        .where(eq(schema.exportJobs.id, exportId));
}

/**
 * Xử lý job "export.excel": tạo workbook xlsx, lưu vào storage tại "exports/<id>.xlsx",
 * cập nhật trạng thái DONE/FAILED và thông báo EXPORT_READY cho người yêu cầu.
 */
export async function handleExportExcel(
    data: JobMap["export.excel"],
): Promise<{ status: "DONE" | "FAILED" | "SKIPPED"; fileKey?: string }> {
    const [job] = await db
        .select()
        .from(schema.exportJobs)
        .where(eq(schema.exportJobs.id, data.exportId))
        .limit(1);

    if (!job) {
        log.warn({ exportId: data.exportId }, "export job not found");
        return { status: "SKIPPED" };
    }
    if (job.status === "DONE" && job.fileKey) {
        return { status: "DONE", fileKey: job.fileKey };
    }

    if (!(EXPORT_KINDS as readonly string[]).includes(job.kind)) {
        await markExportFailed(job.id, `Loại xuất dữ liệu không hợp lệ: ${job.kind}`);
        return { status: "FAILED" };
    }

    const actor = await loadActor(job.userId);
    if (!actor) {
        await markExportFailed(job.id, "Tài khoản yêu cầu không còn hoạt động");
        return { status: "FAILED" };
    }

    try {
        const workbook = await buildWorkbook(job.kind as ExportKind, job.params ?? {}, actor);
        const raw = await workbook.xlsx.writeBuffer();
        const buffer = Buffer.from(raw);
        const fileKey = `exports/${job.id}.xlsx`;

        await getStorage().put(fileKey, buffer, XLSX_MIME);

        await withTx(async (tx, after) => {
            await tx
                .update(schema.exportJobs)
                .set({ status: "DONE", fileKey, error: null, updatedAt: new Date() })
                .where(eq(schema.exportJobs.id, job.id));

            await notify(tx, after, {
                userId: job.userId,
                type: "EXPORT_READY",
                title: "Tệp xuất Excel đã sẵn sàng",
                body: `Yêu cầu xuất dữ liệu (${job.kind}) đã hoàn tất và sẵn sàng tải xuống.`,
                link: `/api/v1/exports/${job.id}`,
                dedupeKey: `export-ready:${job.id}`,
                email: true,
            });
        });

        log.info({ exportId: job.id, kind: job.kind, bytes: buffer.length }, "export excel done");
        return { status: "DONE", fileKey };
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await markExportFailed(job.id, message);
        log.error({ exportId: job.id, kind: job.kind, err: message }, "export excel failed");
        if (err instanceof AppError) return { status: "FAILED" };
        throw err;
    }
}
