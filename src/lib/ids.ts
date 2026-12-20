import { v7 as uuidv7 } from "uuid";

/** Khóa chính UUIDv7: sắp xếp theo thời gian, tốt cho index B-tree. */
export const newId = (): string => uuidv7();
