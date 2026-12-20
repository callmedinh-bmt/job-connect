import type { ChallengeDraftInput } from "./dto";

export interface ValidationLimits { maxEstimatedHours: number }

/**
 * Kiểm tra một bản nháp đã đủ điều kiện gửi duyệt (quy tắc 2, 3, 4).
 * Trả về lỗi theo từng trường (khóa là tên trường; tiêu chí dùng "criteria", kỹ năng dùng "skills").
 * Điều kiện: có mô tả vấn đề (problem), sản phẩm cần nộp (deliverables), 3..8 tiêu chí tổng trọng số đúng 100,
 * ít nhất 1 kỹ năng REQUIRED, candidateSlots >= 1, positions >= 1 và positions <= candidateSlots, đủ 4 mốc thời gian,
 * thứ tự opensAt < applyDeadline <= workStartsAt < submitDeadline, estimatedHours <= maxEstimatedHours,
 * điều khoản sở hữu: ipOwnership != STUDENT thì ipTermsText không rỗng. benefitMin <= benefitMax khi cùng có.
 * Hạn nộp phải cách workStartsAt ít nhất estimatedHours giờ.
 */
export function validateForSubmission(_draft: ChallengeDraftInput, _limits: ValidationLimits): Record<string, string> {
    throw new Error("not implemented");
}
