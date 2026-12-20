# Brief chung cho mọi sub-agent frontend (JobConnect)

Đọc kỹ trước khi làm. Dự án: D:/code/JobConnect (Next.js 16 App Router, React 19, TS strict, Tailwind v4, Untitled UI + React Aria). Đọc CLAUDE.md, PRODUCT.md, docs/API.md, docs/design/jobconnect.html. Next.js ở bản này KHÁC kiến thức cũ: khi dùng API Next (params là Promise, searchParams là Promise, proxy.ts, cache...) hãy đọc node_modules/next/dist/docs/ trước. Package manager: pnpm. Không chạy app, không chạy Docker, không git add/commit.

## Chế độ thiết kế (impeccable): Operate cho dashboard/app, Persuade cho trang chủ
- Nền trắng, viền mảnh, chữ rõ, khoảng cách đều. Đỏ PTIT chỉ cho nút chính, liên kết, mục đang chọn, điểm nhấn; KHÔNG tô mảng đỏ lớn trong dashboard.
- Chỉ dùng token ngữ nghĩa: text-primary/secondary/tertiary, bg-primary/secondary, border-secondary, fg-*, text-brand-*, bg-brand-solid... Cấm text-gray-*, bg-red-*, mã màu hex trong component.
- Cấm: thẻ icon+tiêu đề+đoạn văn cùng cỡ làm khung trang; kicker/eyebrow phía trên tiêu đề; số mục 01/02/03; gradient text; viền trái màu dày; lồng thẻ trong thẻ; emoji làm icon; modal khi có thể làm inline; hero-metric (số to + nhãn nhỏ lặp lại).
- Icon: chỉ @untitledui/icons, truyền dạng component (iconLeading={Icon}). Chữ Inter. Toàn bộ UI tiếng Việt đúng dấu, câu ngắn. Hiển thị giờ theo Asia/Ho_Chi_Minh qua src/lib/datetime.ts.
- Lỗi/xóa phân biệt bằng icon + chữ + kiểu viền, không chỉ màu. Điểm AI luôn dùng component AiScore (nhãn "AI gợi ý", nút "Cách tính", "Báo điểm chưa đúng").
- Mọi màn hình có đủ: loading (skeleton, file loading.tsx hoặc Suspense), rỗng (EmptyState có việc tiếp theo), lỗi (ErrorState có Thử lại), không có quyền (ForbiddenState).
- Mật độ thông tin cao nhưng có thứ bậc: quan trọng nhất ở trên cùng bên trái; phần phụ vào tab/khung mở rộng. Dashboard: số liệu có so sánh kỳ trước, biểu đồ, việc cần xử lý kèm hạn, hoạt động gần đây, lịch sắp tới. Danh sách: tìm kiếm, lọc nhiều điều kiện lưu trên URL (searchParams), sắp xếp, chọn cột, chọn nhiều dòng, xuất Excel, phân trang cursor. Chi tiết: tóm tắt đầu trang, tab, cột bên, dòng thời gian trạng thái. Form: nhóm mục, gợi ý, ví dụ, đếm ký tự, lỗi ngay tại ô, tự lưu nháp (localStorage) khi là form dài.
- Responsive 375/768/1280/1536; không tràn chữ; bàn phím dùng được; focus rõ; có nhãn cho input. Chuyển động 150-250ms, chỉ để báo trạng thái.
- TUYỆT ĐỐI không dữ liệu viết cứng/giả trong component, không TODO, không nút chết, không trang "sắp ra mắt". Mọi số liệu lấy từ DB qua service/API.

## Quy ước code
- File kebab-case. Import từ react-aria-components phải đặt tên Aria* (Button as AriaButton). Component Untitled UI ở src/components/base/** và src/components/application/**; thêm component thiếu bằng `pnpm dlx untitledui@latest add <tên>` (chỉ bản miễn phí) hoặc tự dựng từ component gốc.
- Component dùng chung đã có ở src/components/shared: PageHeader, StatCard, DataTable(+BulkAction, exportEndpoint), FilterBar, StatusBadge(kind: challenge|application|company|appeal|interview), Timeline, EmptyState, ErrorState, ForbiddenState, CursorPagination, charts (BarChartCard, LineChartCard, HistogramCard, FunnelCard, RadarCard), AiScore, FormSection+CharCounter, ConfirmDialog, Toaster/useToast, skeletons, use-api (useApiMutation, apiFetch, describeError). Shell ở src/components/shell. Đọc file trước khi dùng, KHÔNG sửa các file này trừ khi brief cho phép; cần biến thể mới thì tạo component mới trong thư mục tính năng.
- Server Component (page.tsx) lấy actor bằng getActor()/requirePageActor (src/lib/session.ts) và gọi THẲNG hàm service/queries trong src/modules/* (không fetch ngược HTTP). Phân quyền thật nằm ở service. Phần tương tác (form, bấm nút) là Client Component ("use client") gọi /api/v1/* qua apiFetch/useApiMutation, rồi router.refresh(). searchParams/params là Promise, phải await.
- Dữ liệu truyền từ server sang client phải serialize được (Date -> ISO string).
- Nếu cần dữ liệu mà service/route chưa có: viết thêm hàm nhỏ trong file queries/service tương ứng hoặc route mới trong src/app/api/v1 (theo mẫu route hiện có: kiểm tra đầu vào bằng Zod, gọi service, lỗi theo AppError), ghi rõ trong KẾT QUẢ.
- Mỗi lần xong chạy: pnpm typecheck và pnpm lint (chỉ sửa lỗi trong file của bạn). Không để console.log.
- Chỉ sửa các file trong phần "File được sửa" của brief việc. Không đụng file ngoài.
