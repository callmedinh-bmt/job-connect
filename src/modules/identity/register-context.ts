import { AsyncLocalStorage } from "node:async_hooks";
import type { UserRole } from "../common/enums";

/**
 * Better Auth endpoint công khai không cho client tự đặt role (input:false).
 * Service đăng ký đặt role hợp lệ (STUDENT hoặc COMPANY) qua ngữ cảnh này; hook tạo user đọc lại.
 */
export const registerContext = new AsyncLocalStorage<{ role: UserRole }>();
