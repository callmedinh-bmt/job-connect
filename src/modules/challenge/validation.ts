import { validateCriteriaWeights } from "@/modules/grading/scoring";
import type { ChallengeDraftInput } from "./dto";

export interface ValidationLimits { maxEstimatedHours: number }

const HOUR_MS = 3_600_000;

function toValidDate(value: Date | string | null | undefined): Date | null {
    if (value == null) return null;
    const d = value instanceof Date ? value : new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
}

function validateTextAndCounts(draft: ChallengeDraftInput, limits: ValidationLimits, errors: Record<string, string>): void {
    if (typeof draft.problem !== "string" || draft.problem.trim().length === 0) {
        errors.problem = "Mô tả vấn đề không được để trống";
    }
    if (typeof draft.deliverables !== "string" || draft.deliverables.trim().length === 0) {
        errors.deliverables = "Sản phẩm cần nộp không được để trống";
    }

    const criteria = draft.criteria ?? [];
    const weightCheck = validateCriteriaWeights(criteria.map((c) => c.weight));
    if (!weightCheck.ok) {
        errors.criteria = weightCheck.error;
    } else if (criteria.some((c) => typeof c.name !== "string" || c.name.trim().length < 2)) {
        errors.criteria = "Tên mỗi tiêu chí phải có ít nhất 2 ký tự";
    }

    const skills = draft.skills ?? [];
    if (!skills.some((s) => s.kind === "REQUIRED")) {
        errors.skills = "Cần ít nhất một kỹ năng bắt buộc";
    }

    if (draft.candidateSlots == null || !Number.isInteger(draft.candidateSlots) || draft.candidateSlots < 1) {
        errors.candidateSlots = "Số suất làm bài phải từ 1 trở lên";
    }
    if (draft.positions == null || !Number.isInteger(draft.positions) || draft.positions < 1) {
        errors.positions = "Số vị trí tuyển phải từ 1 trở lên";
    } else if (draft.candidateSlots != null && draft.positions > draft.candidateSlots) {
        errors.positions = "Số vị trí tuyển không được vượt quá số suất làm bài";
    }

    if (draft.estimatedHours == null || !Number.isInteger(draft.estimatedHours) || draft.estimatedHours < 1 || draft.estimatedHours > limits.maxEstimatedHours) {
        errors.estimatedHours = `Số giờ ước tính phải từ 1 đến ${limits.maxEstimatedHours} giờ`;
    }
}

function validateTimeline(draft: ChallengeDraftInput, errors: Record<string, string>): void {
    const opensAt = toValidDate(draft.opensAt);
    const applyDeadline = toValidDate(draft.applyDeadline);
    const workStartsAt = toValidDate(draft.workStartsAt);
    const submitDeadline = toValidDate(draft.submitDeadline);

    if (!opensAt) errors.opensAt = "Bắt buộc chọn thời điểm mở nhận đơn";
    if (!applyDeadline) errors.applyDeadline = "Bắt buộc chọn hạn ứng tuyển";
    if (!workStartsAt) errors.workStartsAt = "Bắt buộc chọn thời điểm bắt đầu làm bài";
    if (!submitDeadline) errors.submitDeadline = "Bắt buộc chọn hạn nộp bài";
    if (!opensAt || !applyDeadline || !workStartsAt || !submitDeadline) return;

    if (opensAt.getTime() >= applyDeadline.getTime()) {
        errors.applyDeadline = "Hạn ứng tuyển phải sau thời điểm mở nhận đơn";
    }
    if (applyDeadline.getTime() > workStartsAt.getTime()) {
        errors.workStartsAt = "Thời điểm bắt đầu làm bài không được trước hạn ứng tuyển";
    }
    if (workStartsAt.getTime() >= submitDeadline.getTime()) {
        errors.submitDeadline = "Hạn nộp bài phải sau thời điểm bắt đầu làm bài";
        return;
    }
    const hours = draft.estimatedHours;
    if (hours != null && hours > 0 && submitDeadline.getTime() - workStartsAt.getTime() < hours * HOUR_MS) {
        errors.submitDeadline = `Hạn nộp bài phải cách thời điểm bắt đầu làm bài ít nhất ${hours} giờ`;
    }
}

function validateTermsAndBenefits(draft: ChallengeDraftInput, errors: Record<string, string>): void {
    const ipOwnership = draft.ipOwnership ?? "STUDENT";
    if (ipOwnership !== "STUDENT" && (typeof draft.ipTermsText !== "string" || draft.ipTermsText.trim().length === 0)) {
        errors.ipTermsText = "Bắt buộc nhập điều khoản sở hữu trí tuệ khi quyền sở hữu không thuộc về sinh viên";
    }
    if (draft.benefitMin != null && draft.benefitMax != null && draft.benefitMin > draft.benefitMax) {
        errors.benefitMin = "Mức quyền lợi tối thiểu không được lớn hơn mức tối đa";
    }
}

/**
 * Kiểm tra một bản nháp đã đủ điều kiện gửi duyệt (quy tắc 2, 3, 4).
 * Trả về lỗi theo từng trường (khóa là tên trường; tiêu chí dùng "criteria", kỹ năng dùng "skills").
 * Điều kiện: có mô tả vấn đề (problem), sản phẩm cần nộp (deliverables), 3..8 tiêu chí tổng trọng số đúng 100,
 * ít nhất 1 kỹ năng REQUIRED, candidateSlots >= 1, positions >= 1 và positions <= candidateSlots, đủ 4 mốc thời gian,
 * thứ tự opensAt < applyDeadline <= workStartsAt < submitDeadline, estimatedHours <= maxEstimatedHours,
 * điều khoản sở hữu: ipOwnership != STUDENT thì ipTermsText không rỗng. benefitMin <= benefitMax khi cùng có.
 * Hạn nộp phải cách workStartsAt ít nhất estimatedHours giờ.
 */
export function validateForSubmission(draft: ChallengeDraftInput, limits: ValidationLimits): Record<string, string> {
    const errors: Record<string, string> = {};
    validateTextAndCounts(draft, limits, errors);
    validateTimeline(draft, errors);
    validateTermsAndBenefits(draft, errors);
    return errors;
}
