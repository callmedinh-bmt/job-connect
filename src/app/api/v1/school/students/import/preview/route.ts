import { route } from "@/lib/api";
import { previewStudentsImport, readExcelUploadBuffer } from "@/modules/school/import";

export const POST = route({ roles: ["SCHOOL"] }, async ({ actor, req }) => {
    const buffer = await readExcelUploadBuffer(req);
    return previewStudentsImport(actor, buffer);
});
