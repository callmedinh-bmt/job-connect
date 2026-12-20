import type { Actor } from "@/lib/session";
import type { SubmissionInput } from "../application/dto";
import type { Clock } from "../common/types";

const ni = (): never => { throw new Error("not implemented"); };

/**
 * Nộp bài (STUDENT chủ đơn). Điều kiện: đơn SHORTLISTED hoặc SUBMITTED; challenge ở IN_PROGRESS; now <= submitDeadline (giờ server, tham số clock để test;
 * quá hạn → DEADLINE_PASSED). Phải có ít nhất một trong repoUrl/demoUrl/videoUrl/files (VALIDATION). Chỉ https.
 * Khóa dòng đơn (FOR UPDATE); version = max(version)+1; giữ mọi phiên bản. Lần đầu: SHORTLISTED → SUBMITTED (đặt submittedAt = thời điểm bản đầu),
 * ghi lịch sử, thông báo công ty. Hai lần nộp đồng thời không được trùng version. Sát hạn: now == submitDeadline vẫn được. Trả { version }.
 */
export async function submitWork(_actor: Actor, _applicationId: string, _input: SubmissionInput, _clock?: Clock): Promise<{ version: number }> { return ni(); }

/**
 * Liệt kê các phiên bản. Sinh viên chủ đơn thấy luôn. Thành viên công ty chỉ thấy khi challenge ở GRADING hoặc CLOSED (trước đó FORBIDDEN),
 * và chỉ bản cuối cùng được chấm (isFinal) cùng lịch sử. Người khác → NOT_FOUND.
 */
export async function listSubmissionVersions(_actor: Actor, _applicationId: string): Promise<{ version: number; submittedAt: Date; isFinal: boolean; repoUrl: string | null; demoUrl: string | null; videoUrl: string | null; notes: string; files: { id: string; fileName: string; size: number; kind: string }[] }[]> { return ni(); }
