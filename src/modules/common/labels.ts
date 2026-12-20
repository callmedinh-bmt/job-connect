import type { ApplicationStatus, AppealStatus, ChallengeStatus, CompanyStatus, InterviewStatus, IpOwnership, WorkMode } from "./enums";

export type BadgeColor = "gray" | "brand" | "error" | "warning" | "success" | "blue" | "indigo" | "purple" | "orange";
export interface LabelInfo { label: string; color: BadgeColor }

export const CHALLENGE_STATUS_LABEL: Record<ChallengeStatus, LabelInfo> = {
    DRAFT: { label: "Bản nháp", color: "gray" },
    PENDING_REVIEW: { label: "Chờ duyệt", color: "warning" },
    CHANGES_REQUESTED: { label: "Cần chỉnh sửa", color: "orange" },
    REJECTED: { label: "Bị từ chối", color: "error" },
    APPROVED: { label: "Đã duyệt", color: "blue" },
    OPEN: { label: "Đang nhận đơn", color: "success" },
    SCREENING: { label: "Lọc hồ sơ", color: "indigo" },
    IN_PROGRESS: { label: "Đang làm bài", color: "brand" },
    GRADING: { label: "Đang chấm", color: "purple" },
    CLOSED: { label: "Đã kết thúc", color: "gray" },
    CANCELLED: { label: "Đã hủy", color: "error" },
};

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, LabelInfo> = {
    APPLIED: { label: "Đã ứng tuyển", color: "gray" },
    SHORTLISTED: { label: "Vào vòng làm bài", color: "blue" },
    SUBMITTED: { label: "Đã nộp bài", color: "indigo" },
    GRADED: { label: "Đã chấm", color: "purple" },
    INTERVIEW: { label: "Phỏng vấn", color: "brand" },
    SELECTED: { label: "Được chọn", color: "success" },
    NOT_SELECTED: { label: "Không được chọn", color: "gray" },
    REJECTED: { label: "Bị loại", color: "error" },
    FORFEITED: { label: "Quá hạn nộp", color: "orange" },
    WITHDRAWN: { label: "Đã rút", color: "gray" },
};

export const COMPANY_STATUS_LABEL: Record<CompanyStatus, LabelInfo> = {
    PENDING: { label: "Chờ xác minh", color: "warning" },
    VERIFIED: { label: "Đã xác minh", color: "success" },
    REJECTED: { label: "Bị từ chối", color: "error" },
    SUSPENDED: { label: "Tạm khóa", color: "orange" },
};

export const APPEAL_STATUS_LABEL: Record<AppealStatus, LabelInfo> = {
    OPEN: { label: "Chờ xử lý", color: "warning" },
    COMPANY_REPLIED: { label: "Doanh nghiệp đã trả lời", color: "blue" },
    RESOLVED_UPHELD: { label: "Giữ nguyên kết quả", color: "gray" },
    RESOLVED_ADJUSTED: { label: "Đã điều chỉnh", color: "success" },
};

export const INTERVIEW_STATUS_LABEL: Record<InterviewStatus, LabelInfo> = {
    PROPOSED: { label: "Chờ xác nhận", color: "warning" },
    CONFIRMED: { label: "Đã xác nhận", color: "success" },
    RESCHEDULE_REQUESTED: { label: "Xin đổi giờ", color: "orange" },
    DONE: { label: "Đã phỏng vấn", color: "gray" },
    CANCELLED: { label: "Đã hủy", color: "error" },
};

export const WORK_MODE_LABEL: Record<WorkMode, string> = { ONSITE: "Tại văn phòng", REMOTE: "Từ xa", HYBRID: "Kết hợp" };
export const IP_LABEL: Record<IpOwnership, string> = {
    STUDENT: "Sinh viên sở hữu bài làm", COMPANY: "Doanh nghiệp sở hữu bài làm", SHARED: "Đồng sở hữu",
};
export const ROLE_LABEL = { STUDENT: "Sinh viên", COMPANY: "Doanh nghiệp", SCHOOL: "Nhà trường" } as const;
export const MEMBER_ROLE_LABEL = { OWNER: "Chủ sở hữu", RECRUITER: "Tuyển dụng", REVIEWER: "Người chấm" } as const;
export const PROJECT_KIND_LABEL = { PROJECT: "Dự án", CERTIFICATE: "Chứng chỉ", EXPERIENCE: "Kinh nghiệm" } as const;

export const FIT_COMPONENT_LABEL = {
    required: "Kỹ năng bắt buộc", content: "Nội dung hồ sơ", preferred: "Kỹ năng ưu tiên", conditions: "Điều kiện",
} as const;
