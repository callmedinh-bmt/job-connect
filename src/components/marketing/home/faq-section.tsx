"use client";

import { useState } from "react";
import { ArrowRight, ChevronDown } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { cx } from "@/utils/cx";

interface FaqItem {
    id: string;
    question: string;
    answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
    {
        id: "who-can-register",
        question: "Ai có thể đăng ký tài khoản trên JobConnect?",
        answer: "Sinh viên PTIT và đại diện doanh nghiệp có thể đăng ký trực tiếp trên hệ thống. Tài khoản cán bộ nhà trường được quản trị viên cấp nội bộ để đảm bảo đúng thẩm quyền kiểm duyệt.",
    },
    {
        id: "ip-ownership",
        question: "Sản phẩm sinh viên nộp cho bài toán thuộc quyền sở hữu của ai?",
        answer: "Mặc định quyền sở hữu trí tuệ thuộc về sinh viên thực hiện bài làm. Nếu doanh nghiệp có thỏa thuận chia sẻ hoặc chuyển giao riêng, điều khoản đó phải được nêu rõ ngay trong đề bài, được nhà trường phê duyệt và có sự đồng ý của sinh viên trước khi nộp.",
    },
    {
        id: "ai-score",
        question: "Điểm phù hợp AI có tự động loại hồ sơ sinh viên không?",
        answer: "Không. Điểm AI chỉ đóng vai trò gợi ý giúp sinh viên nhận biết kỹ năng còn thiếu và giúp doanh nghiệp tham khảo nhanh. Danh sách ứng viên mặc định sắp theo thời gian nộp; mọi quyết định chọn hoặc loại đều do con người thực hiện và phải ghi rõ lý do.",
    },
    {
        id: "appeal",
        question: "Nếu sinh viên thấy điểm chấm chưa thỏa đáng thì xử lý thế nào?",
        answer: "Sau khi kết quả được công bố, sinh viên có thể xem chi tiết điểm theo từng tiêu chí, nhận xét của người chấm và gửi yêu cầu phúc tra ngay trên hệ thống. Doanh nghiệp và cán bộ nhà trường sẽ tiếp nhận và phản hồi theo quy trình có lưu lịch sử.",
    },
    {
        id: "company-verify",
        question: "Doanh nghiệp cần điều kiện gì để đăng bài toán tuyển dụng?",
        answer: "Doanh nghiệp cần hoàn thiện hồ sơ pháp lý (mã số thuế, giấy phép kinh doanh, người đại diện) để nhà trường xác minh. Sau khi xác minh, mỗi bài toán mới đều cần qua bước kiểm duyệt nội dung và tiêu chí chấm trước khi mở ứng tuyển.",
    },
    {
        id: "data-retention",
        question: "Hồ sơ và CV của sinh viên được lưu trữ ở phía doanh nghiệp trong bao lâu?",
        answer: "Mỗi đơn ứng tuyển đều gắn thời hạn lưu trữ bản sao hồ sơ. Khi hết hạn mà sinh viên không gia hạn đồng ý, hệ thống tự động xóa bản sao hồ sơ và CV khỏi phía doanh nghiệp. Sinh viên cũng có thể chủ động bật/tắt chia sẻ điểm AI và kết quả bài làm trước.",
    },
];

export interface FaqSectionProps {
    isAuthenticated: boolean;
    dashboardHref?: string;
}

export function FaqSection({ isAuthenticated, dashboardHref }: FaqSectionProps) {
    const [openId, setOpenId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);

    return (
        <section className="bg-secondary py-16 sm:py-20 lg:py-24">
            <div className="mx-auto max-w-container px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
                    <div className="lg:col-span-4">
                        <h2 className="text-display-xs font-semibold tracking-tight text-primary sm:text-display-sm">
                            Câu hỏi thường gặp
                        </h2>
                        <p className="mt-3 text-md leading-relaxed text-tertiary">
                            Những quy tắc cốt lõi về đăng ký, quyền sở hữu bài làm, chấm điểm và bảo vệ dữ liệu trên hệ thống.
                        </p>
                    </div>

                    <div className="lg:col-span-8">
                        <div className="divide-y divide-border-secondary rounded-2xl border border-secondary bg-primary">
                            {FAQ_ITEMS.map((item) => {
                                const isOpen = openId === item.id;
                                const panelId = `faq-panel-${item.id}`;
                                const buttonId = `faq-trigger-${item.id}`;

                                return (
                                    <div key={item.id}>
                                        <h3 className="m-0">
                                            <button
                                                id={buttonId}
                                                type="button"
                                                aria-expanded={isOpen}
                                                aria-controls={panelId}
                                                onClick={() => setOpenId(isOpen ? null : item.id)}
                                                className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left text-md font-semibold text-primary transition duration-150 hover:bg-primary_hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand sm:px-6 sm:py-5"
                                            >
                                                <span>{item.question}</span>
                                                <ChevronDown
                                                    className={cx(
                                                        "size-5 shrink-0 text-fg-quaternary transition-transform duration-200",
                                                        isOpen && "rotate-180 text-fg-brand-primary",
                                                    )}
                                                    aria-hidden="true"
                                                />
                                            </button>
                                        </h3>
                                        <div
                                            id={panelId}
                                            role="region"
                                            aria-labelledby={buttonId}
                                            hidden={!isOpen}
                                            className="px-5 pb-5 text-sm leading-relaxed text-tertiary sm:px-6"
                                        >
                                            {item.answer}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* Khối kêu gọi hành động cuối trang */}
                <div className="mt-16 rounded-2xl border border-secondary bg-primary p-6 sm:mt-20 sm:p-10">
                    <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                        <div className="max-w-2xl">
                            <h2 className="text-display-xs font-semibold tracking-tight text-primary sm:text-display-sm">
                                Sẵn sàng bắt đầu với bài toán thực tế đầu tiên?
                            </h2>
                            <p className="mt-2 text-md text-tertiary">
                                Khám phá các bài toán đang mở từ doanh nghiệp đã xác minh hoặc tạo tài khoản để ứng tuyển ngay.
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                            <Button href="/challenges" size="lg" color="primary" iconTrailing={ArrowRight}>
                                Xem bài toán
                            </Button>
                            {isAuthenticated && dashboardHref ? (
                                <Button href={dashboardHref} size="lg" color="secondary">
                                    Vào bảng điều khiển
                                </Button>
                            ) : (
                                <>
                                    <Button href="/register" size="lg" color="secondary">
                                        Đăng ký
                                    </Button>
                                    <Button href="/login" size="lg" color="tertiary">
                                        Đăng nhập
                                    </Button>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
