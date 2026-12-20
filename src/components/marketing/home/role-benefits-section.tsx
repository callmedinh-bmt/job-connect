"use client";

import { ArrowRight, Building07, CheckCircle, GraduationHat01, ShieldTick } from "@untitledui/icons";
import { Tabs } from "@/components/application/tabs/tabs";
import { Button } from "@/components/base/buttons/button";

interface RoleBenefit {
    id: string;
    label: string;
    icon: typeof GraduationHat01;
    headline: string;
    summary: string;
    points: string[];
    ctaLabel: string;
    ctaHref: string;
    secondaryLabel: string;
    secondaryHref: string;
}

const ROLE_BENEFITS: RoleBenefit[] = [
    {
        id: "student",
        label: "Sinh viên",
        icon: GraduationHat01,
        headline: "Ghi điểm bằng sản phẩm thật, biết rõ mình mạnh ở đâu",
        summary:
            "Thay vì gửi CV và chờ hồi âm mơ hồ, sinh viên PTIT trực tiếp giải quyết bài toán kỹ thuật từ doanh nghiệp và nhận phản hồi theo từng tiêu chí.",
        points: [
            "Xem trước đề bài, khối lượng giờ ước tính, trợ cấp và toàn bộ bảng tiêu chí trước khi ứng tuyển.",
            "Hệ thống gợi ý mức độ phù hợp (AI gợi ý) chỉ rõ kỹ năng khớp, kỹ năng còn thiếu và 3 việc nên bổ sung.",
            "Nộp bài có lưu lịch sử phiên bản, xem điểm từng tiêu chí so với trung bình và gửi phúc tra nếu có chênh lệch.",
            "Chủ động bật hoặc tắt chia sẻ kết quả bài trước, kiểm soát hiển thị điểm AI, tải xuống hoặc xóa dữ liệu cá nhân.",
        ],
        ctaLabel: "Đăng ký tài khoản sinh viên",
        ctaHref: "/register",
        secondaryLabel: "Xem bài toán đang mở",
        secondaryHref: "/challenges",
    },
    {
        id: "company",
        label: "Doanh nghiệp",
        icon: Building07,
        headline: "Đánh giá đúng năng lực giải quyết vấn đề, giảm sai lệch tuyển dụng",
        summary:
            "Đặt bài toán sát với công việc thực tế tại đội ngũ của bạn, chấm bài có cấu trúc và rút ngắn thời gian tìm ứng viên phù hợp.",
        points: [
            "Trình tạo bài toán nhiều bước kèm mẫu tiêu chí dựng sẵn, tự động kiểm tra tổng trọng số 100%.",
            "Quản lý ứng viên tập trung: lọc theo kỹ năng, ngành, GPA; so sánh tối đa 4 hồ sơ; gợi ý tiềm năng từ AI có giải thích.",
            "Giao diện chấm bài chia đôi màn hình, hỗ trợ phân công nhiều người chấm và cảnh báo khi lệch từ 3 điểm.",
            "Phân quyền nội bộ rõ ràng theo vai trò Chủ sở hữu, Tuyển dụng và Người chấm; xuất báo cáo Excel nhanh chóng.",
        ],
        ctaLabel: "Đăng ký doanh nghiệp",
        ctaHref: "/register",
        secondaryLabel: "Xem bài toán mẫu trên hệ thống",
        secondaryHref: "/challenges",
    },
    {
        id: "school",
        label: "Nhà trường",
        icon: ShieldTick,
        headline: "Giám sát chất lượng kết nối doanh nghiệp và bảo vệ quyền lợi sinh viên",
        summary:
            "Cán bộ nhà trường kiểm duyệt từng bài toán trước khi công bố, xác minh doanh nghiệp và theo dõi số liệu tuyển dụng theo khoa, ngành, học kỳ.",
        points: [
            "Duyệt bài toán theo danh sách kiểm tra chuẩn: đề rõ ràng, khối lượng hợp lý, tiêu chí đo được, quyền lợi minh bạch.",
            "Xác minh giấy phép doanh nghiệp, quản lý danh sách sinh viên và nhập dữ liệu hàng loạt từ tệp Excel.",
            "Cảnh báo tự động doanh nghiệp trễ hạn công bố kết quả, tiếp nhận và xử lý phúc tra hoặc báo cáo vi phạm.",
            "Giám sát phân bố điểm AI theo khoa/ngành, phản hồi điểm chưa đúng và có công tắc tắt toàn bộ AI khi cần.",
        ],
        ctaLabel: "Đăng nhập cổng quản trị",
        ctaHref: "/login",
        secondaryLabel: "Xem bài toán đã kiểm duyệt",
        secondaryHref: "/challenges",
    },
];

export function RoleBenefitsSection() {
    return (
        <section className="border-b border-secondary bg-secondary py-16 sm:py-20 lg:py-24">
            <div className="mx-auto max-w-container px-4 sm:px-6 lg:px-8">
                <div className="max-w-2xl">
                    <h2 className="text-display-xs font-semibold tracking-tight text-primary sm:text-display-sm">
                        Thiết kế riêng cho từng vai trò
                    </h2>
                    <p className="mt-3 text-md text-tertiary">
                        Chọn vai trò để xem quyền lợi và công cụ cụ thể trong hệ thống.
                    </p>
                </div>

                <Tabs defaultSelectedKey="student" className="mt-8">
                    <Tabs.List type="button-border" size="md" aria-label="Lợi ích theo vai trò" className="w-full overflow-x-auto sm:w-max">
                        {ROLE_BENEFITS.map((role) => (
                            <Tabs.Item key={role.id} id={role.id} icon={role.icon}>
                                {role.label}
                            </Tabs.Item>
                        ))}
                    </Tabs.List>

                    {ROLE_BENEFITS.map((role) => (
                        <Tabs.Panel key={role.id} id={role.id} className="mt-6">
                            <div className="grid grid-cols-1 gap-8 rounded-2xl border border-secondary bg-primary p-6 sm:p-8 lg:grid-cols-12 lg:gap-10">
                                <div className="flex flex-col justify-between lg:col-span-5">
                                    <div>
                                        <h3 className="text-xl font-semibold text-primary sm:text-display-xs">{role.headline}</h3>
                                        <p className="mt-3 text-md leading-relaxed text-tertiary">{role.summary}</p>
                                    </div>
                                    <div className="mt-6 flex flex-wrap items-center gap-3">
                                        <Button href={role.ctaHref} size="md" color="primary" iconTrailing={ArrowRight}>
                                            {role.ctaLabel}
                                        </Button>
                                        <Button href={role.secondaryHref} size="md" color="secondary">
                                            {role.secondaryLabel}
                                        </Button>
                                    </div>
                                </div>

                                <ul className="space-y-3.5 lg:col-span-7 lg:border-l lg:border-secondary lg:pl-8">
                                    {role.points.map((point) => (
                                        <li key={point} className="flex items-start gap-3">
                                            <CheckCircle className="mt-0.5 size-5 shrink-0 text-fg-brand-primary" aria-hidden="true" />
                                            <span className="text-sm leading-relaxed text-secondary sm:text-md">{point}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </Tabs.Panel>
                    ))}
                </Tabs>
            </div>
        </section>
    );
}
