# Product

## Register
product (dashboard/app) với một bề mặt giới thiệu công khai (trang chủ, brand).

## Users
- Sinh viên PTIT: tìm bài toán thực tế, ứng tuyển, làm bài, xem kết quả minh bạch.
- Doanh nghiệp: đăng bài toán, lọc ứng viên, chấm theo tiêu chí công bố, công bố kết quả đúng hạn.
- Nhà trường (cán bộ, quản trị): duyệt bài toán, xác minh, giám sát tuân thủ và AI.

## Product Purpose
PTIT Student JobConnect (tên ngắn JobConnect): tuyển dụng sinh viên qua bài toán thực tế của doanh nghiệp. Minh bạch tiêu chí, quyền sở hữu bài làm thuộc sinh viên theo mặc định, AI chỉ gợi ý.

## Brand Personality
Đáng tin, rõ ràng, nghiêm túc nhưng gần gũi. Đỏ PTIT (#C8102E) dùng cho hành động chính và điểm nhấn, không tô mảng lớn trong dashboard.

## Anti-references
Giao diện "AI SaaS" tím gradient, thẻ số liệu giống hệt nhau, lời nhận xét hay logo đối tác bịa, trang trống chỉ có tiêu đề.

## Design Principles
1. Thông tin dày nhưng có thứ bậc: điều quan trọng nhất ở trên cùng bên trái.
2. Mọi số liệu lấy từ PostgreSQL; không dữ liệu giả trong component.
3. Lỗi và hành động xóa phân biệt bằng biểu tượng, chữ và kiểu viền, không chỉ bằng màu.
4. AI luôn có nhãn "AI gợi ý", nút "Cách tính" và nút "Báo điểm chưa đúng".
5. Tiếng Việt đúng dấu, câu ngắn; WCAG 2.1 AA.

## Accessibility & Inclusion
WCAG 2.1 AA, dùng được bằng bàn phím, focus rõ, prefers-reduced-motion thay nền 3D bằng gradient tĩnh.
