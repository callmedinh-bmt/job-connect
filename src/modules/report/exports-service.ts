import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { newId } from "@/lib/ids";
import { moduleLogger } from "@/lib/logger";
import { enqueue } from "@/lib/queue";
import type { Actor } from "@/lib/session";
import { getStorage } from "@/lib/storage";
import { AppError } from "@/modules/common/errors";
import { audit, withTx } from "@/modules/common/tx";
import { assertExportAccess, EXPORT_KINDS, type ExportKind } from "./export";

const log = moduleLogger("report:exports");
const SIGNED_URL_TTL_SECONDS = 300;
const uuidSchema = z.string().uuid();

export const createExportSchema = z.object({
    kind: z.enum(EXPORT_KINDS),
    params: z.record(z.string(), z.unknown()).default({}),
});

export interface ExportJobView {
    id: string;
    kind: string;
    status: "PENDING" | "DONE" | "FAILED";
    downloadUrl?: string;
    error?: string;
    createdAt: Date;
    updatedAt: Date;
}

/** Tạo yêu cầu xuất Excel (PENDING) và đưa job "export.excel" vào hàng đợi sau khi commit. */
export async function createExport(
    actor: Actor,
    kind: ExportKind,
    params: Record<string, unknown> = {},
): Promise<{ id: string }> {
    if (!(EXPORT_KINDS as readonly string[]).includes(kind)) {
        throw new AppError("VALIDATION", "Loại xuất dữ liệu không hợp lệ", { kind: "Giá trị không hợp lệ" });
    }
    await assertExportAccess(actor, kind, params);

    const id = newId();
    await withTx(async (tx, after) => {
        await tx.insert(schema.exportJobs).values({
            id,
            userId: actor.id,
            kind,
            params,
            status: "PENDING",
        });
        await audit(tx, {
            actorId: actor.id,
            action: "export.create",
            entityType: "export_job",
            entityId: id,
            after: { kind },
            requestId: actor.requestId,
        });
        after.push(() => enqueue("export.excel", { exportId: id }, { jobId: `export_${id}` }));
    });

    log.info({ exportId: id, kind, actorId: actor.id, requestId: actor.requestId }, "export job created");
    return { id };
}

/** Xem trạng thái job xuất Excel và đường dẫn tải có ký (chỉ chủ sở hữu job mới được xem). */
export async function getExport(actor: Actor, id: string): Promise<ExportJobView> {
    if (!uuidSchema.safeParse(id).success) {
        throw new AppError("NOT_FOUND", "Không tìm thấy yêu cầu xuất dữ liệu");
    }

    const [job] = await db
        .select()
        .from(schema.exportJobs)
        .where(eq(schema.exportJobs.id, id))
        .limit(1);

    if (!job || job.userId !== actor.id) {
        throw new AppError("NOT_FOUND", "Không tìm thấy yêu cầu xuất dữ liệu");
    }

    let downloadUrl: string | undefined;
    if (job.status === "DONE" && job.fileKey) {
        const fileName = `jobconnect-${job.kind}-${job.id.slice(0, 8)}.xlsx`;
        downloadUrl = await getStorage().signedUrl(job.fileKey, fileName, SIGNED_URL_TTL_SECONDS);
    }

    return {
        id: job.id,
        kind: job.kind,
        status: job.status,
        ...(downloadUrl ? { downloadUrl } : {}),
        ...(job.error ? { error: job.error } : {}),
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
    };
}
