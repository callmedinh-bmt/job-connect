import { route } from "@/lib/api";
import { commitStudentsImport, readExcelUploadBuffer } from "@/modules/school/import";

export const POST = route({ roles: ["SCHOOL"] }, async ({ actor, req }) => {
    const buffer = await readExcelUploadBuffer(req);
    return commitStudentsImport(actor, buffer);
});
