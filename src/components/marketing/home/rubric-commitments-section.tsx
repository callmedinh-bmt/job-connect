import { CheckCircle, FileCheck02, Lock01, Shield01 } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";

// Dữ liệu ví dụ minh họa cấu trúc bảng tiêu chí chấm (không phải số liệu thực tế)
const EXAMPLE_RUBRIC = [
    {
        name: "Kiến trúc & chất lượng mã nguồn",
        category: "Kỹ thuật",
        weight: 30,
        detail: "Cấu trúc mô-đun rõ ràng, xử lý lỗi đầy đủ, tuân thủ kiểu dữ liệu và không có lỗi bảo mật cơ bản.",
    },
    {
        name: "Hoàn thiện chức năng & xử lý biên",
        category: "Sản phẩm",
        weight: 30,
        detail: "Đáp ứng đủ yêu cầu đề bài, xử lý được dữ liệu rỗng, trùng lặp và các tình huống ngoại lệ.",
    },
    {
        name: "Kiểm thử & tài liệu hướng dẫn",
        category: "Chất lượng",
        weight: 20,
        detail: "Có test tự động cho logic cốt lõi, README mô tả cách cài đặt, chạy thử và quyết định thiết kế.",
    },
    {
        name: "Trình bày & bản chạy thử (demo)",
        category: "Giao tiếp",
        weight: 20,
        detail: "Bản demo hoạt động ổn định, giải thích mạch lạc phương án lựa chọn và giới hạn của giải pháp.",
    },
] as const;

const COMMITMENTS = [
    {
        icon: FileCheck02,
        title: "Quyền sở hữu bài làm thuộc sinh viên theo mặc định",
        description:
            "Toàn bộ mã nguồn, báo cáo và sản phẩm nộp mặc định thuộc quyền sở hữu của sinh viên. Nếu doanh nghiệp có điều khoản chia sẻ hoặc chuyển giao riêng, nội dung phải được khai báo công khai trong đề bài, được nhà trường duyệt và sinh viên xác nhận đồng ý trước khi nộp.",
        guarantee: "Điều khoản IP được gắn phiên bản và lưu bằng chứng đồng ý theo từng đơn.",
    },
    {
        icon: Lock01,
        title: "Kiểm soát dữ liệu cá nhân & tự động xóa khi hết hạn",
        description:
            "Bản sao hồ sơ và CV gửi cho doanh nghiệp có thời hạn lưu trữ rõ ràng và được hệ thống tự động xóa khi hết hạn. Sinh viên chủ động bật/tắt chia sẻ kết quả bài trước, quản lý các đồng ý dữ liệu, tải xuống hoặc yêu cầu xóa dữ liệu cá nhân bất cứ lúc nào.",
        guarantee: "Mọi truy cập tệp đính kèm đều kiểm tra quyền và cấp đường dẫn có ký, có hạn.",
    },
    {
        icon: Shield01,
        title: "AI chỉ gợi ý, không tự loại ứng viên",
        description:
            "Mọi điểm phù hợp đều gắn nhãn “AI gợi ý”, đi kèm nút xem cách tính và nút báo điểm chưa đúng. Danh sách ứng viên mặc định sắp theo thời gian nộp đơn; nhà trường giám sát phân bố điểm theo khoa/ngành và có công tắc tắt toàn bộ AI khi cần.",
        guarantee: "Đổi tên, giới tính, ngày sinh hay ảnh đại diện không làm thay đổi điểm AI.",
    },
] as const;

export function RubricCommitmentsSection() {
    return (
        <section className="border-b border-secondary bg-primary py-16 sm:py-20 lg:py-24">
            <div className="mx-auto max-w-container px-4 sm:px-6 lg:px-8">
                {/* Ví dụ bảng tiêu chí chấm */}
                <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
                    <div className="lg:col-span-5">
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-display-xs font-semibold tracking-tight text-primary sm:text-display-sm">
                                Minh bạch từng điểm số
                            </h2>
                            <Badge color="gray" size="sm">
                                Ví dụ minh họa
                            </Badge>
                        </div>
                        <p className="mt-3 text-md leading-relaxed text-tertiary">
                            Trước khi một bài toán được mở, doanh nghiệp bắt buộc công bố bảng tiêu chí chấm có tổng trọng số đúng 100%.
                            Sau khi bài mở ứng tuyển, hệ thống khóa bảng tiêu chí để tránh thay đổi giữa chừng.
                        </p>
                        <ul className="mt-5 space-y-2.5 text-sm text-secondary">
                            <li className="flex items-start gap-2.5">
                                <CheckCircle className="mt-0.5 size-4 shrink-0 text-fg-brand-primary" aria-hidden="true" />
                                <span>Điểm tổng tính theo trọng số từng tiêu chí trên thang 0 – 10.</span>
                            </li>
                            <li className="flex items-start gap-2.5">
                                <CheckCircle className="mt-0.5 size-4 shrink-0 text-fg-brand-primary" aria-hidden="true" />
                                <span>Nếu có nhiều người chấm và độ lệch từ 3 điểm trở lên, hệ thống cảnh báo để rà soát lại.</span>
                            </li>
                            <li className="flex items-start gap-2.5">
                                <CheckCircle className="mt-0.5 size-4 shrink-0 text-fg-brand-primary" aria-hidden="true" />
                                <span>Sinh viên xem được điểm từng mục so với trung bình và có quyền gửi yêu cầu phúc tra.</span>
                            </li>
                        </ul>
                    </div>

                    <div className="lg:col-span-7">
                        <div className="overflow-hidden rounded-2xl border border-secondary bg-primary">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-secondary bg-secondary px-5 py-3.5">
                                <span className="text-sm font-semibold text-primary">
                                    Ví dụ minh họa: Bảng tiêu chí chấm bài toán Web/API
                                </span>
                                <span className="tabular text-xs font-medium text-tertiary">Thang điểm 0 – 10</span>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[480px] border-collapse text-left text-sm">
                                    <thead>
                                        <tr className="border-b border-secondary text-xs font-medium text-tertiary">
                                            <th scope="col" className="px-5 py-3">Tiêu chí đánh giá</th>
                                            <th scope="col" className="px-4 py-3">Nhóm</th>
                                            <th scope="col" className="px-5 py-3 text-right">Trọng số</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-secondary">
                                        {EXAMPLE_RUBRIC.map((row) => (
                                            <tr key={row.name}>
                                                <td className="px-5 py-3.5 align-top">
                                                    <p className="font-medium text-primary">{row.name}</p>
                                                    <p className="mt-0.5 text-xs leading-relaxed text-tertiary">{row.detail}</p>
                                                </td>
                                                <td className="px-4 py-3.5 align-top whitespace-nowrap text-xs text-secondary">
                                                    {row.category}
                                                </td>
                                                <td className="tabular px-5 py-3.5 text-right align-top font-semibold text-primary">
                                                    {row.weight}%
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    <tfoot>
                                        <tr className="border-t border-secondary bg-secondary/60 font-semibold text-primary">
                                            <td colSpan={2} className="px-5 py-3 text-xs uppercase tracking-wide text-secondary">
                                                Tổng trọng số bắt buộc (ví dụ minh họa)
                                            </td>
                                            <td className="tabular px-5 py-3 text-right text-brand-secondary">100%</td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Cam kết quyền sở hữu bài làm và dữ liệu cá nhân */}
                <div className="mt-16 border-t border-secondary pt-14 sm:mt-20 sm:pt-16">
                    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
                        <div className="lg:col-span-4">
                            <h2 className="text-display-xs font-semibold tracking-tight text-primary sm:text-display-sm">
                                Cam kết quyền sở hữu bài làm và dữ liệu cá nhân
                            </h2>
                            <p className="mt-3 text-md leading-relaxed text-tertiary">
                                Các quy tắc bảo vệ sinh viên được thiết kế trực tiếp vào luồng dữ liệu và kiểm duyệt của hệ thống.
                            </p>
                        </div>

                        <dl className="divide-y divide-border-secondary border-y border-secondary lg:col-span-8">
                            {COMMITMENTS.map((item) => {
                                const Icon = item.icon;
                                return (
                                    <div key={item.title} className="grid grid-cols-1 gap-3 py-5 sm:grid-cols-12 sm:gap-6">
                                        <dt className="flex items-start gap-3 sm:col-span-5">
                                            <Icon className="mt-0.5 size-5 shrink-0 text-fg-brand-primary" aria-hidden="true" />
                                            <span className="text-md font-semibold text-primary">{item.title}</span>
                                        </dt>
                                        <dd className="space-y-2 sm:col-span-7">
                                            <p className="text-sm leading-relaxed text-tertiary">{item.description}</p>
                                            <p className="text-xs font-medium text-secondary">{item.guarantee}</p>
                                        </dd>
                                    </div>
                                );
                            })}
                        </dl>
                    </div>
                </div>
            </div>
        </section>
    );
}
