import { NetworkScene } from "@/components/three/network-scene";

const PROCESS_STEPS = [
    {
        step: "Bước 1",
        title: "Doanh nghiệp tạo bài toán & tiêu chí",
        description: "Mô tả bối cảnh thực tế, sản phẩm cần nộp, quyền lợi, điều khoản sở hữu và bảng tiêu chí đủ 100% trọng số.",
        actor: "Doanh nghiệp",
    },
    {
        step: "Bước 2",
        title: "Nhà trường kiểm duyệt nội dung",
        description: "Cán bộ rà soát độ rõ ràng của đề, khối lượng giờ làm, tính đo được của tiêu chí và quyền lợi sinh viên trước khi mở.",
        actor: "Nhà trường",
    },
    {
        step: "Bước 3",
        title: "Sinh viên tìm kiếm & ứng tuyển",
        description: "Lọc theo kỹ năng, lĩnh vực, trợ cấp; sinh viên đăng nhập thấy thêm mức độ phù hợp kèm giải thích chi tiết.",
        actor: "Sinh viên",
    },
    {
        step: "Bước 4",
        title: "Sàng lọc suất làm bài",
        description: "Doanh nghiệp xem hồ sơ, chọn ứng viên vào danh sách làm bài theo đúng số suất đã công bố; từ chối phải ghi lý do.",
        actor: "Doanh nghiệp",
    },
    {
        step: "Bước 5",
        title: "Thực hiện & nộp sản phẩm",
        description: "Sinh viên nộp liên kết mã nguồn, bản chạy thử, video hoặc báo cáo trong không gian làm bài có lưu lịch sử phiên bản.",
        actor: "Sinh viên",
    },
    {
        step: "Bước 6",
        title: "Chấm điểm & xếp hạng minh bạch",
        description: "Chấm theo từng tiêu chí đã khóa; cảnh báo tự động khi hai người chấm lệch từ 3 điểm để đảm bảo công bằng.",
        actor: "Doanh nghiệp",
    },
    {
        step: "Bước 7",
        title: "Phỏng vấn, công bố & phúc tra",
        description: "Đặt lịch phỏng vấn, công bố kết quả đúng hạn cam kết. Sinh viên xem nhận xét chi tiết và có quyền gửi phúc tra.",
        actor: "Cả 3 bên",
    },
] as const;

export function ProcessSection() {
    return (
        <section className="border-b border-secondary bg-primary py-16 sm:py-20 lg:py-24">
            <div className="mx-auto max-w-container px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-12">
                    <div className="lg:col-span-5">
                        <h2 className="text-display-xs font-semibold tracking-tight text-primary sm:text-display-sm">
                            Ba bên kết nối trên một quy trình kiểm soát được
                        </h2>
                        <p className="mt-4 text-md leading-relaxed text-tertiary">
                            Doanh nghiệp mang bài toán thật vào trường, nhà trường đóng vai trò kiểm duyệt và bảo vệ quyền lợi,
                            sinh viên chứng minh năng lực qua sản phẩm cụ thể thay vì đánh giá cảm tính.
                        </p>

                        <div className="mt-6">
                            <NetworkScene />
                        </div>
                    </div>

                    <div className="lg:col-span-7">
                        <h3 className="text-lg font-semibold text-primary">Quy trình 7 bước từ đề bài đến tuyển dụng</h3>
                        <ol className="mt-5 divide-y divide-border-secondary border-y border-secondary">
                            {PROCESS_STEPS.map((item) => (
                                <li key={item.step} className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-12 sm:items-baseline sm:gap-4">
                                    <div className="flex items-center justify-between gap-2 sm:col-span-3 sm:flex-col sm:items-start">
                                        <span className="tabular text-sm font-semibold text-brand-secondary">{item.step}</span>
                                        <span className="text-xs font-medium text-quaternary">{item.actor}</span>
                                    </div>
                                    <div className="sm:col-span-9">
                                        <p className="text-md font-semibold text-primary">{item.title}</p>
                                        <p className="mt-1 text-sm leading-relaxed text-tertiary">{item.description}</p>
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </div>
                </div>
            </div>
        </section>
    );
}
