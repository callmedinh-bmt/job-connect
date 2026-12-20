// Hỏi xác nhận trước thao tác xóa dữ liệu; thoát mã 1 nếu không gõ "yes".
import { createInterface } from "node:readline/promises";

const rl = createInterface({ input: process.stdin, output: process.stdout });
const answer = await rl.question(`${process.argv[2] ?? "Tiếp tục?"} (gõ yes để đồng ý): `);
rl.close();
if (answer.trim() !== "yes") {
    process.stderr.write("Đã hủy.\n");
    process.exit(1);
}
