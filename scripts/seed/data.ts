/** Dữ liệu tĩnh của seed. Mọi tên người, doanh nghiệp, địa chỉ đều là hư cấu. */

export const SCHOOL = { name: "Học viện Công nghệ Bưu chính Viễn thông", code: "PTIT" } as const;

export type Archetype = "web" | "backend" | "data" | "security" | "devops" | "biz" | "design";

export const FACULTIES = [
    { code: "CNTT", name: "Khoa Công nghệ thông tin" },
    { code: "VT", name: "Khoa Viễn thông" },
    { code: "ATTT", name: "Khoa An toàn thông tin" },
    { code: "QTKD", name: "Khoa Quản trị kinh doanh" },
    { code: "DPT", name: "Khoa Công nghệ đa phương tiện" },
] as const;

/** facultyIdx là chỉ số trong FACULTIES; tag dùng cho mã sinh viên. */
export const MAJORS: { facultyIdx: number; code: string; name: string; tag: string; archetypes: Archetype[] }[] = [
    { facultyIdx: 0, code: "7480201", name: "Công nghệ thông tin", tag: "CN", archetypes: ["web", "backend", "data"] },
    { facultyIdx: 0, code: "7480101", name: "Khoa học máy tính", tag: "KH", archetypes: ["data", "backend"] },
    { facultyIdx: 0, code: "7480104", name: "Hệ thống thông tin", tag: "HT", archetypes: ["backend", "data", "biz"] },
    { facultyIdx: 1, code: "7520207", name: "Kỹ thuật điện tử viễn thông", tag: "VT", archetypes: ["devops", "backend"] },
    { facultyIdx: 1, code: "7480102", name: "Mạng máy tính và truyền thông dữ liệu", tag: "MM", archetypes: ["devops", "security"] },
    { facultyIdx: 1, code: "7480108", name: "Công nghệ Internet vạn vật (IoT)", tag: "IO", archetypes: ["backend", "devops"] },
    { facultyIdx: 2, code: "7480202", name: "An toàn thông tin", tag: "AT", archetypes: ["security", "devops"] },
    { facultyIdx: 2, code: "7480203", name: "Kỹ thuật mật mã", tag: "MA", archetypes: ["security"] },
    { facultyIdx: 3, code: "7340101", name: "Quản trị kinh doanh", tag: "QT", archetypes: ["biz"] },
    { facultyIdx: 3, code: "7340122", name: "Thương mại điện tử", tag: "TM", archetypes: ["biz", "web"] },
    { facultyIdx: 4, code: "7320104", name: "Công nghệ đa phương tiện", tag: "PT", archetypes: ["design", "web"] },
    { facultyIdx: 4, code: "7210403", name: "Thiết kế đồ họa và truyền thông", tag: "DH", archetypes: ["design"] },
];

export const SKILLS: { name: string; category: string }[] = [
    ...["Python", "Java", "JavaScript", "TypeScript", "C++", "Go", "C#", "SQL"].map((name) => ({ name, category: "Ngôn ngữ lập trình" })),
    ...["React", "Next.js", "Vue.js", "HTML/CSS", "Tailwind CSS"].map((name) => ({ name, category: "Frontend" })),
    ...["Node.js", "Spring Boot", "FastAPI", "REST API", "GraphQL"].map((name) => ({ name, category: "Backend" })),
    ...["PostgreSQL", "MongoDB", "Redis", "Pandas", "Power BI"].map((name) => ({ name, category: "Dữ liệu" })),
    ...["Machine Learning", "Deep Learning", "NLP", "Computer Vision"].map((name) => ({ name, category: "Trí tuệ nhân tạo" })),
    ...["Docker", "Kubernetes", "Git", "CI/CD", "Linux", "AWS"].map((name) => ({ name, category: "DevOps" })),
    ...["An toàn ứng dụng web", "Mạng máy tính"].map((name) => ({ name, category: "Bảo mật và mạng" })),
    ...["Figma", "UI/UX"].map((name) => ({ name, category: "Thiết kế" })),
    ...["Phân tích nghiệp vụ", "Quản lý dự án", "Viết tài liệu kỹ thuật"].map((name) => ({ name, category: "Kỹ năng mềm" })),
    ...["Rust", "PHP", "Kotlin", "Swift", "Dart"].map((name) => ({ name, category: "Ngôn ngữ lập trình" })),
    ...["Angular", "Svelte"].map((name) => ({ name, category: "Frontend" })),
    ...["Django", "Flask", "Laravel", "NestJS"].map((name) => ({ name, category: "Backend" })),
    ...["MySQL", "Elasticsearch", "Kafka", "Tableau"].map((name) => ({ name, category: "Dữ liệu" })),
    ...["TensorFlow", "PyTorch"].map((name) => ({ name, category: "Trí tuệ nhân tạo" })),
    ...["Terraform", "Jenkins"].map((name) => ({ name, category: "DevOps" })),
];

export const SKILL_POOLS: Record<Archetype, string[]> = {
    web: ["JavaScript", "TypeScript", "React", "Next.js", "HTML/CSS", "Tailwind CSS", "Node.js", "REST API", "Git", "Vue.js"],
    backend: ["Java", "Spring Boot", "SQL", "PostgreSQL", "Redis", "REST API", "Docker", "Git", "Python", "FastAPI", "Go", "Node.js", "MongoDB"],
    data: ["Python", "Pandas", "SQL", "Machine Learning", "Deep Learning", "NLP", "Power BI", "PostgreSQL", "Computer Vision"],
    security: ["Linux", "Mạng máy tính", "An toàn ứng dụng web", "Python", "Docker", "C++", "REST API"],
    devops: ["Docker", "Kubernetes", "CI/CD", "Linux", "AWS", "Git", "Go", "Python", "Mạng máy tính"],
    biz: ["Phân tích nghiệp vụ", "Quản lý dự án", "Viết tài liệu kỹ thuật", "SQL", "Power BI", "Figma", "UI/UX"],
    design: ["Figma", "UI/UX", "HTML/CSS", "JavaScript", "React", "Tailwind CSS", "Viết tài liệu kỹ thuật"],
};

export const HEADLINES: Record<Archetype, string[]> = {
    web: ["Sinh viên lập trình web, yêu thích React và TypeScript", "Frontend developer đang học, thích dựng giao diện mượt"],
    backend: ["Sinh viên backend, quan tâm thiết kế API và cơ sở dữ liệu", "Thích xây dịch vụ ổn định, tối ưu truy vấn"],
    data: ["Sinh viên khoa học dữ liệu, thích phân tích và học máy", "Đang theo đuổi AI ứng dụng và xử lý ngôn ngữ"],
    security: ["Sinh viên an toàn thông tin, thích kiểm thử bảo mật", "Quan tâm bảo mật ứng dụng web và hạ tầng mạng"],
    devops: ["Sinh viên DevOps, thích tự động hóa và container", "Quan tâm hạ tầng đám mây và CI/CD"],
    biz: ["Sinh viên phân tích nghiệp vụ, thích làm cầu nối giữa kinh doanh và kỹ thuật", "Quan tâm quản lý sản phẩm và phân tích dữ liệu kinh doanh"],
    design: ["Sinh viên thiết kế sản phẩm số, thích nghiên cứu trải nghiệm người dùng", "Làm giao diện và đồ họa, quan tâm UI/UX"],
};

export const BIOS = [
    "Đã làm vài dự án nhóm trên lớp và một dự án cá nhân đăng trên GitHub. Mong muốn thử sức với bài toán thực tế của doanh nghiệp.",
    "Tham gia câu lạc bộ lập trình của trường từ năm hai, từng tổ chức buổi chia sẻ nội bộ cho các bạn cùng khóa.",
    "Thường làm việc nhóm 3 đến 5 người, quen quy trình Git flow và review mã cho nhau.",
    "Thích tự học qua tài liệu chính thức và các cuộc thi nhỏ; đang tìm cơ hội để áp dụng vào sản phẩm thật.",
    "Từng thực hiện đồ án môn học đạt điểm A, muốn rèn thêm kỹ năng làm việc với yêu cầu từ khách hàng thật.",
];

export const GOALS = [
    "Trở thành kỹ sư phần mềm có nền tảng vững và được làm việc ở môi trường sản phẩm.",
    "Có kinh nghiệm thực chiến trước khi tốt nghiệp và nhận được lời mời thực tập chính thức.",
    "Xây dựng portfolio với các bài toán thực tế để ứng tuyển vị trí fresher.",
    "Học hỏi từ đội ngũ có kinh nghiệm và đóng góp vào một sản phẩm đang vận hành.",
];

export interface ProjectTemplate { title: string; description: string }
export const PROJECTS: Record<Archetype, ProjectTemplate[]> = {
    web: [
        { title: "Ứng dụng quản lý công việc nhóm", description: "Bảng kanban kéo thả, đăng nhập bằng JWT, triển khai trên Vercel." },
        { title: "Trang bán hàng mini", description: "Giỏ hàng, thanh toán giả lập và trang quản trị sản phẩm bằng React và Node.js." },
        { title: "Blog cá nhân dùng Next.js", description: "Trang tĩnh có tìm kiếm, tối ưu SEO và điểm Lighthouse trên 90." },
    ],
    backend: [
        { title: "API đặt phòng họp", description: "REST API có phân quyền, chống đặt trùng bằng khóa giao dịch trên PostgreSQL." },
        { title: "Hệ thống rút gọn liên kết", description: "Thống kê lượt truy cập theo thời gian thực, dùng Redis làm bộ đệm." },
        { title: "Dịch vụ thông báo qua email", description: "Hàng đợi tác vụ nền có thử lại và ghi log theo từng yêu cầu." },
    ],
    data: [
        { title: "Dự đoán giá nhà theo khu vực", description: "Làm sạch dữ liệu, hồi quy gradient boosting, đánh giá bằng cross-validation." },
        { title: "Phân loại cảm xúc bình luận tiếng Việt", description: "Tinh chỉnh mô hình PhoBERT trên tập 20 nghìn bình luận, F1 đạt 0,87." },
        { title: "Dashboard doanh thu cửa hàng", description: "Tổng hợp dữ liệu bán hàng bằng Pandas và trực quan hóa trên Power BI." },
    ],
    security: [
        { title: "Phòng thí nghiệm lỗ hổng web", description: "Dựng môi trường DVWA bằng Docker và viết báo cáo khai thác kèm cách khắc phục." },
        { title: "Công cụ quét cổng và dịch vụ", description: "Quét song song, xuất báo cáo JSON, viết bằng Python." },
        { title: "Giám sát log đăng nhập bất thường", description: "Quy tắc phát hiện brute-force và gửi cảnh báo qua webhook." },
    ],
    devops: [
        { title: "Pipeline CI/CD cho ứng dụng Node.js", description: "Build, kiểm thử, quét lỗ hổng phụ thuộc và triển khai tự động bằng GitHub Actions." },
        { title: "Cụm Kubernetes thử nghiệm", description: "Triển khai 3 dịch vụ có autoscaling và giám sát bằng Prometheus." },
        { title: "Tự động hóa sao lưu cơ sở dữ liệu", description: "Script sao lưu định kỳ lên S3 và kiểm tra khôi phục hằng tuần." },
    ],
    biz: [
        { title: "Phân tích quy trình đặt hàng", description: "Vẽ BPMN, viết user story và đề xuất cải tiến rút ngắn 30% thời gian xử lý." },
        { title: "Khảo sát nhu cầu ứng dụng học tập", description: "Phỏng vấn 25 sinh viên, tổng hợp persona và yêu cầu chức năng." },
        { title: "Báo cáo KPI bán hàng bằng Power BI", description: "Mô hình dữ liệu sao, bộ lọc theo chi nhánh và so sánh cùng kỳ." },
    ],
    design: [
        { title: "Thiết kế lại ứng dụng đặt đồ ăn", description: "Nghiên cứu người dùng, wireframe và prototype có thể bấm trong Figma." },
        { title: "Bộ nhận diện cho câu lạc bộ sinh viên", description: "Logo, bảng màu, mẫu bài đăng mạng xã hội và hướng dẫn sử dụng." },
        { title: "Landing page cho sản phẩm khởi nghiệp", description: "Thiết kế và code HTML/CSS, tương thích di động." },
    ],
};

export const CERTIFICATES = [
    { title: "Chứng chỉ Google Data Analytics (tương đương)", issuer: "Coursera" },
    { title: "AWS Cloud Practitioner (khóa học chuẩn bị)", issuer: "AWS Training" },
    { title: "Chứng chỉ IELTS 6.5", issuer: "British Council" },
    { title: "Chứng chỉ Meta Front-End Developer (tương đương)", issuer: "Coursera" },
];

export const LOCATIONS = ["Hà Nội", "TP. Hồ Chí Minh", "Đà Nẵng"] as const;

export const SURNAMES = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Vũ", "Đặng", "Bùi", "Đỗ", "Hồ", "Ngô", "Dương", "Lý", "Phan", "Trương"];
export const MALE = { middle: ["Văn", "Đức", "Minh", "Quang", "Hữu", "Thành", "Gia", "Anh", "Tuấn", "Công"], given: ["Hùng", "Dũng", "Nam", "Khôi", "Long", "Phong", "Sơn", "Tùng", "Việt", "Hiếu", "Bách", "Đạt", "Kiên", "Lâm", "Trung"] };
export const FEMALE = { middle: ["Thị", "Ngọc", "Thu", "Khánh", "Phương", "Mai", "Bảo", "Diệu", "Hà", "Thùy"], given: ["Lan", "Hương", "Linh", "Trang", "Ngân", "Chi", "Vy", "Thảo", "Nhung", "Quỳnh", "Yến", "Hạnh", "My", "Trâm", "Giang"] };

export interface CompanyDef { name: string; domain: string; industry: string; size: string; city: string; about: string; status: "VERIFIED" | "PENDING" | "REJECTED" }
const BASE_COMPANIES: CompanyDef[] = [
    { name: "Công ty TNHH Giải pháp Nam Phong", domain: "namphong-tech.example", industry: "Phần mềm", size: "51-200", city: "Hà Nội", about: "Phát triển phần mềm quản lý cho chuỗi phòng khám và nhà thuốc (doanh nghiệp hư cấu dùng cho dữ liệu mẫu).", status: "VERIFIED" },
    { name: "Công ty CP Công nghệ Hải Đăng", domain: "haidang-digital.example", industry: "Tài chính - Fintech", size: "51-200", city: "Hà Nội", about: "Nền tảng thanh toán và ví điện tử cho doanh nghiệp nhỏ (doanh nghiệp hư cấu).", status: "VERIFIED" },
    { name: "Công ty TNHH Vạn Xuân Data", domain: "vanxuan-data.example", industry: "Thương mại điện tử", size: "201-500", city: "TP. Hồ Chí Minh", about: "Vận hành sàn thương mại điện tử và hệ thống gợi ý sản phẩm (doanh nghiệp hư cấu).", status: "VERIFIED" },
    { name: "Công ty CP Lam Sơn Logistics", domain: "lamson-logistics.example", industry: "Logistics", size: "201-500", city: "Đà Nẵng", about: "Giải pháp theo dõi vận đơn và tối ưu tuyến giao hàng (doanh nghiệp hư cấu).", status: "VERIFIED" },
    { name: "Công ty TNHH An ninh mạng Kim Cương", domain: "kimcuong-sec.example", industry: "An toàn thông tin", size: "11-50", city: "Hà Nội", about: "Tư vấn và kiểm thử xâm nhập cho ngân hàng, bảo hiểm (doanh nghiệp hư cấu).", status: "VERIFIED" },
    { name: "Công ty TNHH Bình Minh AI Lab", domain: "binhminh-ai.example", industry: "Trí tuệ nhân tạo", size: "11-50", city: "TP. Hồ Chí Minh", about: "Phòng thí nghiệm AI ứng dụng, thị giác máy tính cho bán lẻ (doanh nghiệp hư cấu).", status: "VERIFIED" },
    { name: "Công ty CP Mộc Lan EduTech", domain: "moclan-edu.example", industry: "Giáo dục", size: "51-200", city: "Hà Nội", about: "Ứng dụng học trực tuyến cho học sinh và sinh viên (doanh nghiệp hư cấu).", status: "VERIFIED" },
    { name: "Công ty TNHH Đại Dương Mobile", domain: "daiduong-mobile.example", industry: "Phần mềm", size: "51-200", city: "Đà Nẵng", about: "Phát triển ứng dụng đặt vé và sự kiện (doanh nghiệp hư cấu).", status: "VERIFIED" },
    { name: "Công ty CP Sông Hồng IoT", domain: "songhong-iot.example", industry: "Internet vạn vật", size: "51-200", city: "Hà Nội", about: "Thiết bị cảm biến và nền tảng dữ liệu cho nhà máy thông minh (doanh nghiệp hư cấu).", status: "VERIFIED" },
    { name: "Công ty TNHH Thăng Long Hospitality", domain: "thanglong-hosp.example", industry: "Du lịch - Khách sạn", size: "201-500", city: "Hà Nội", about: "Quản lý chuỗi khách sạn và hệ thống đặt phòng (doanh nghiệp hư cấu).", status: "VERIFIED" },
    { name: "Công ty TNHH Phượng Hoàng Games", domain: "phuonghoang-games.example", industry: "Trò chơi điện tử", size: "11-50", city: "TP. Hồ Chí Minh", about: "Studio game di động đang chờ nhà trường xác minh (doanh nghiệp hư cấu).", status: "PENDING" },
    { name: "Công ty TNHH Tân Á Trading", domain: "tana-trading.example", industry: "Thương mại", size: "1-10", city: "Hà Nội", about: "Hồ sơ bị từ chối do giấy phép kinh doanh không hợp lệ (doanh nghiệp hư cấu).", status: "REJECTED" },
];

const toAscii = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const EXTRA_COMPANY_SEEDS: [string, string][] = [
    ["Rạng Đông Software", "Phần mềm"], ["Cửu Long Cloud", "Điện toán đám mây"], ["Trường Sơn Analytics", "Phân tích dữ liệu"], ["Hồng Hà Fintech", "Tài chính - Fintech"],
    ["Bạch Mã Security", "An toàn thông tin"], ["Phú Xuân Retail Tech", "Thương mại điện tử"], ["Ngọc Lan Health", "Y tế số"], ["Thiên Mã Robotics", "Trí tuệ nhân tạo"],
    ["Âu Lạc Media", "Truyền thông số"], ["Đông Du EduTech", "Giáo dục"], ["Sao Mai Telecom", "Viễn thông"], ["Hương Giang Travel", "Du lịch - Khách sạn"],
    ["Bảo Long Insurtech", "Bảo hiểm số"], ["Cẩm Thạch Games", "Trò chơi điện tử"], ["Linh Chi Agritech", "Nông nghiệp thông minh"], ["Minh Châu Logistics", "Logistics"],
    ["Thanh Bình DevOps", "Phần mềm"], ["Kim Ngưu Mobile", "Phần mềm"], ["Hoàng Mai IoT", "Internet vạn vật"], ["Lạc Hồng Data", "Phân tích dữ liệu"],
    ["Tây Sơn Embedded", "Hệ thống nhúng"], ["Việt Tiến Commerce", "Thương mại điện tử"], ["An Phước Bank Tech", "Tài chính - Fintech"], ["Quang Trung Cyber", "An toàn thông tin"],
    ["Hạ Long Smart City", "Thành phố thông minh"], ["Đại Việt Cloud", "Điện toán đám mây"], ["Thủy Tiên Design Studio", "Thiết kế"], ["Phong Nha Tourism Tech", "Du lịch - Khách sạn"],
    ["Cát Tiên AI", "Trí tuệ nhân tạo"], ["Bắc Hà ERP", "Phần mềm"], ["Nam Sách HR Tech", "Nhân sự số"], ["Tam Đảo Energy Tech", "Năng lượng"],
    ["Ba Vì Foodtech", "Thực phẩm - Đồ uống"], ["Cổ Loa Blockchain Lab", "Công nghệ chuỗi khối"], ["Hội An Creative", "Truyền thông số"], ["Mê Kông Fulfillment", "Logistics"],
];
const SIZES = ["11-50", "51-200", "201-500", "1-10"];
const CITIES = ["Hà Nội", "TP. Hồ Chí Minh", "Đà Nẵng"];
/** 36 doanh nghiệp hư cấu bổ sung (sau 12 doanh nghiệp gốc): đa số VERIFIED, vài hồ sơ PENDING / REJECTED để thử luồng xét duyệt. */
const EXTRA_COMPANIES: CompanyDef[] = EXTRA_COMPANY_SEEDS.map(([short, industry], k) => ({
    name: "Công ty " + (k % 2 === 0 ? "TNHH " : "CP ") + short,
    domain: toAscii(short) + ".example",
    industry, size: SIZES[k % SIZES.length]!, city: CITIES[k % CITIES.length]!,
    about: "Doanh nghiệp hoạt động trong lĩnh vực " + industry.toLowerCase() + " (doanh nghiệp hư cấu dùng cho dữ liệu mẫu).",
    status: k % 12 === 7 ? "PENDING" : k % 17 === 12 ? "REJECTED" : "VERIFIED",
}));
export const COMPANIES: CompanyDef[] = [...BASE_COMPANIES, ...EXTRA_COMPANIES];

const BASE_REPRESENTATIVES = ["Lê Hoài Nam", "Phạm Quốc Bảo", "Vũ Thanh Tùng", "Trần Minh Châu", "Đặng Hữu Phước", "Hoàng Gia Huy", "Ngô Thu Thủy", "Bùi Anh Dũng", "Đỗ Khánh Linh", "Dương Văn Hậu", "Lý Bảo Ngọc", "Phan Quang Vinh"];
export const REPRESENTATIVES: string[] = COMPANIES.map((_, i) => BASE_REPRESENTATIVES[i] ?? [SURNAMES[i % SURNAMES.length], MALE.middle[i % MALE.middle.length], MALE.given[(i * 7) % MALE.given.length]].join(" "));

export type CriteriaTemplate = "backend" | "frontend" | "data" | "short";
export const CRITERIA: Record<CriteriaTemplate, { name: string; description: string; category: string; weight: number }[]> = {
    backend: [
        { name: "Chất lượng mã nguồn", description: "Cấu trúc rõ ràng, đặt tên dễ hiểu, xử lý lỗi đầy đủ.", category: "Kỹ thuật", weight: 30 },
        { name: "Đáp ứng yêu cầu chức năng", description: "Hoàn thành các chức năng đã nêu trong đề bài.", category: "Chức năng", weight: 25 },
        { name: "Thiết kế kiến trúc và cơ sở dữ liệu", description: "Mô hình dữ liệu hợp lý, có chỉ mục và giao dịch đúng chỗ.", category: "Kỹ thuật", weight: 20 },
        { name: "Kiểm thử", description: "Có kiểm thử tự động, bao phủ trường hợp biên.", category: "Chất lượng", weight: 15 },
        { name: "Báo cáo và tài liệu", description: "Hướng dẫn chạy, giải thích quyết định thiết kế.", category: "Trình bày", weight: 10 },
    ],
    frontend: [
        { name: "Giao diện và trải nghiệm", description: "Bố cục rõ ràng, phản hồi trạng thái, dùng được trên di động.", category: "Trải nghiệm", weight: 30 },
        { name: "Chất lượng mã nguồn", description: "Tách thành phần hợp lý, kiểu dữ liệu chặt chẽ.", category: "Kỹ thuật", weight: 25 },
        { name: "Đáp ứng yêu cầu chức năng", description: "Hoàn thành các luồng chính trong đề bài.", category: "Chức năng", weight: 25 },
        { name: "Hiệu năng và khả năng truy cập", description: "Tải nhanh, hỗ trợ bàn phím và đọc màn hình.", category: "Chất lượng", weight: 10 },
        { name: "Báo cáo và tài liệu", description: "Mô tả cách chạy và lý do chọn giải pháp.", category: "Trình bày", weight: 10 },
    ],
    data: [
        { name: "Tiền xử lý dữ liệu", description: "Làm sạch, xử lý thiếu và chuẩn hóa hợp lý.", category: "Dữ liệu", weight: 15 },
        { name: "Chất lượng mô hình hoặc phân tích", description: "Phương pháp phù hợp, kết quả vượt mức cơ sở.", category: "Chuyên môn", weight: 30 },
        { name: "Đánh giá và diễn giải", description: "Chọn thước đo đúng, phân tích lỗi và hạn chế.", category: "Chuyên môn", weight: 20 },
        { name: "Mã nguồn có thể tái lập", description: "Cố định seed, ghi rõ môi trường và lệnh chạy.", category: "Kỹ thuật", weight: 15 },
        { name: "Trực quan hóa", description: "Biểu đồ rõ ràng, trả lời đúng câu hỏi kinh doanh.", category: "Trình bày", weight: 10 },
        { name: "Báo cáo và tài liệu", description: "Trình bày mạch lạc, có kết luận và đề xuất.", category: "Trình bày", weight: 10 },
    ],
    short: [
        { name: "Mức độ hoàn thành", description: "Giải quyết được phạm vi đề bài.", category: "Chức năng", weight: 40 },
        { name: "Phân tích kỹ thuật", description: "Lập luận chặt chẽ, có bằng chứng cụ thể.", category: "Chuyên môn", weight: 35 },
        { name: "Báo cáo và trình bày", description: "Rõ ràng, có cấu trúc, dễ làm theo.", category: "Trình bày", weight: 25 },
    ],
};

export type ChallengeStatusKey =
    | "DRAFT" | "PENDING_REVIEW" | "CHANGES_REQUESTED" | "REJECTED" | "APPROVED" | "OPEN"
    | "SCREENING" | "IN_PROGRESS" | "GRADING" | "CLOSED" | "CANCELLED";

export interface ChallengeDef {
    company: number;
    status: ChallengeStatusKey;
    title: string;
    position: string;
    tpl: CriteriaTemplate;
    req: string[];
    pref: string[];
    summary: string;
}

/** 30 bài toán gốc; thứ tự cố định vì các tài khoản demo gắn với chỉ số (xem seed.ts). */
const BASE_CHALLENGES: ChallengeDef[] = [
    { company: 0, status: "CLOSED", title: "Tối ưu truy vấn báo cáo doanh thu", position: "Backend", tpl: "backend", req: ["SQL", "PostgreSQL", "Node.js"], pref: ["Redis", "Docker"], summary: "Các báo cáo doanh thu theo ngày chạy hơn 20 giây khi dữ liệu vượt 5 triệu dòng; cần phân tích kế hoạch truy vấn và đề xuất cách tối ưu." },
    { company: 0, status: "GRADING", title: "Xây dựng API đặt lịch hẹn khám", position: "Backend", tpl: "backend", req: ["Node.js", "REST API", "PostgreSQL"], pref: ["Docker", "TypeScript"], summary: "Thiết kế API đặt, đổi và hủy lịch khám, bảo đảm không đặt trùng khung giờ của cùng một bác sĩ." },
    { company: 0, status: "OPEN", title: "Trang quản trị kho hàng thời gian thực", position: "Frontend", tpl: "frontend", req: ["React", "TypeScript", "Tailwind CSS"], pref: ["Next.js", "REST API"], summary: "Dựng giao diện theo dõi tồn kho nhiều chi nhánh, cập nhật số liệu liên tục và cảnh báo sắp hết hàng." },
    { company: 0, status: "OPEN", title: "Bảng điều khiển chỉ số vận hành", position: "Phân tích dữ liệu", tpl: "data", req: ["Python", "Pandas", "SQL"], pref: ["Power BI", "PostgreSQL"], summary: "Tổng hợp dữ liệu vận hành của chuỗi phòng khám thành các chỉ số và biểu đồ phục vụ ban giám đốc." },
    { company: 0, status: "IN_PROGRESS", title: "Chatbot hỗ trợ khách hàng bằng tiếng Việt", position: "AI Engineer", tpl: "data", req: ["Python", "NLP", "Machine Learning"], pref: ["FastAPI", "Docker"], summary: "Xây dựng chatbot trả lời câu hỏi thường gặp về lịch khám, giá dịch vụ; đánh giá độ chính xác trên bộ câu hỏi thật." },
    { company: 0, status: "SCREENING", title: "Tự động hóa kiểm thử API", position: "QA Automation", tpl: "short", req: ["Python", "REST API", "CI/CD"], pref: ["Docker", "Git"], summary: "Viết bộ kiểm thử tự động cho 30 endpoint hiện có và tích hợp vào pipeline." },
    { company: 0, status: "DRAFT", title: "Thiết kế lại luồng đăng ký tài khoản", position: "UI/UX", tpl: "frontend", req: ["Figma", "UI/UX", "HTML/CSS"], pref: ["React"], summary: "Đề xuất luồng đăng ký ngắn hơn, giảm tỉ lệ bỏ dở ở bước xác minh số điện thoại." },
    { company: 0, status: "PENDING_REVIEW", title: "Hệ thống thông báo đẩy đa kênh", position: "Backend", tpl: "backend", req: ["Node.js", "Redis", "PostgreSQL"], pref: ["TypeScript", "Docker"], summary: "Gửi thông báo qua email, SMS và ứng dụng với hàng đợi, thử lại và chống gửi trùng." },
    { company: 0, status: "CHANGES_REQUESTED", title: "Phân tích log để phát hiện bất thường", position: "Phân tích dữ liệu", tpl: "data", req: ["Python", "Pandas", "Machine Learning"], pref: ["Linux", "SQL"], summary: "Phát hiện sớm các chuỗi lỗi bất thường trong log ứng dụng bằng phương pháp thống kê hoặc học máy." },
    { company: 1, status: "REJECTED", title: "Công cụ quét lỗ hổng tự động", position: "Security", tpl: "short", req: ["An toàn ứng dụng web", "Python", "Linux"], pref: ["Docker"], summary: "Viết công cụ quét lỗ hổng phổ biến trên hệ thống thật của doanh nghiệp." },
    { company: 1, status: "APPROVED", title: "Ứng dụng quản lý chi tiêu cá nhân", position: "Frontend", tpl: "frontend", req: ["React", "TypeScript", "HTML/CSS"], pref: ["Tailwind CSS", "Git"], summary: "Giao diện ghi chép thu chi, phân loại và biểu đồ theo tháng cho người dùng cá nhân." },
    { company: 1, status: "CLOSED", title: "Cổng thanh toán giả lập", position: "Backend", tpl: "backend", req: ["Java", "Spring Boot", "SQL"], pref: ["PostgreSQL", "Docker"], summary: "Dựng cổng thanh toán giả lập có xử lý idempotency, đối soát và hoàn tiền." },
    { company: 2, status: "CLOSED", title: "Dự đoán nhu cầu tồn kho theo tuần", position: "Data Scientist", tpl: "data", req: ["Python", "Machine Learning", "Pandas"], pref: ["SQL", "Power BI"], summary: "Dự báo nhu cầu theo tuần cho 200 mã hàng để giảm tồn kho và thiếu hàng." },
    { company: 2, status: "CLOSED", title: "Tối ưu hiệu năng trang sản phẩm", position: "Frontend", tpl: "frontend", req: ["JavaScript", "React", "HTML/CSS"], pref: ["Next.js", "TypeScript"], summary: "Giảm thời gian tải trang chi tiết sản phẩm xuống dưới 2 giây trên mạng di động." },
    { company: 2, status: "GRADING", title: "Hệ thống gợi ý sản phẩm đơn giản", position: "AI Engineer", tpl: "data", req: ["Python", "Machine Learning", "SQL"], pref: ["Deep Learning", "Pandas"], summary: "Xây dựng mô hình gợi ý sản phẩm dựa trên lịch sử mua hàng và so sánh với mức cơ sở." },
    { company: 3, status: "OPEN", title: "Kiến trúc microservice cho giao hàng", position: "Backend", tpl: "backend", req: ["Go", "Docker", "REST API"], pref: ["Kubernetes", "PostgreSQL"], summary: "Tách module điều phối giao hàng thành các dịch vụ nhỏ, có kiểm thử tích hợp và tài liệu API." },
    { company: 3, status: "OPEN", title: "Ứng dụng theo dõi đơn hàng trên di động", position: "Frontend", tpl: "frontend", req: ["React", "JavaScript", "REST API"], pref: ["TypeScript", "Figma"], summary: "Giao diện web di động cho khách theo dõi vị trí và trạng thái đơn hàng." },
    { company: 3, status: "IN_PROGRESS", title: "Tối ưu tuyến đường giao hàng", position: "Data Scientist", tpl: "data", req: ["Python", "Pandas", "Machine Learning"], pref: ["SQL"], summary: "Đề xuất thuật toán gom đơn và sắp xếp tuyến để giảm tổng quãng đường của 40 xe." },
    { company: 4, status: "SCREENING", title: "Đánh giá an toàn API nội bộ", position: "Security", tpl: "short", req: ["An toàn ứng dụng web", "REST API", "Linux"], pref: ["Mạng máy tính"], summary: "Kiểm thử một API mẫu trong môi trường phòng thí nghiệm và báo cáo lỗ hổng theo mức độ." },
    { company: 4, status: "CANCELLED", title: "Chuẩn hóa pipeline CI/CD", position: "DevOps", tpl: "short", req: ["CI/CD", "Docker", "Git"], pref: ["Kubernetes", "Linux"], summary: "Thống nhất pipeline build và triển khai cho 6 repository." },
    { company: 4, status: "DRAFT", title: "Tài liệu hóa kiến trúc hệ thống", position: "Technical Writer", tpl: "short", req: ["Viết tài liệu kỹ thuật", "Git"], pref: ["Phân tích nghiệp vụ"], summary: "Viết tài liệu kiến trúc và hướng dẫn tích hợp cho đối tác." },
    { company: 5, status: "OPEN", title: "Nhận diện biển số xe từ ảnh", position: "AI Engineer", tpl: "data", req: ["Python", "Computer Vision", "Deep Learning"], pref: ["Machine Learning", "FastAPI"], summary: "Nhận diện biển số trong ảnh chụp từ camera bãi xe, đo độ chính xác theo điều kiện ánh sáng." },
    { company: 5, status: "CLOSED", title: "Cải thiện độ chính xác tìm kiếm sản phẩm", position: "Backend", tpl: "backend", req: ["Python", "SQL", "PostgreSQL"], pref: ["FastAPI", "Redis"], summary: "Cải thiện kết quả tìm kiếm tiếng Việt có dấu và không dấu bằng full-text search." },
    { company: 6, status: "OPEN", title: "Ứng dụng học từ vựng có yếu tố trò chơi", position: "Frontend", tpl: "frontend", req: ["React", "TypeScript", "Tailwind CSS"], pref: ["Next.js", "Figma"], summary: "Xây dựng màn hình ôn từ vựng với điểm thưởng, chuỗi ngày học và bảng xếp hạng." },
    { company: 6, status: "IN_PROGRESS", title: "Phân tích hành vi học viên", position: "Phân tích dữ liệu", tpl: "data", req: ["SQL", "Python", "Power BI"], pref: ["Pandas"], summary: "Tìm các điểm học viên bỏ dở khóa học và đề xuất can thiệp dựa trên dữ liệu hành vi." },
    { company: 7, status: "GRADING", title: "Mô phỏng tải cho hệ thống đặt vé", position: "Backend", tpl: "backend", req: ["Go", "PostgreSQL", "Docker"], pref: ["Redis", "Kubernetes"], summary: "Thiết kế và chạy kịch bản tải mô phỏng đợt mở bán vé, tìm và khắc phục điểm nghẽn." },
    { company: 7, status: "PENDING_REVIEW", title: "Giao diện quản lý sự kiện", position: "Frontend", tpl: "frontend", req: ["React", "Next.js", "Tailwind CSS"], pref: ["TypeScript"], summary: "Trang quản lý lịch sự kiện, danh sách khách mời và check-in bằng mã QR." },
    { company: 8, status: "OPEN", title: "Kiểm thử bảo mật ứng dụng web mẫu", position: "Security", tpl: "short", req: ["An toàn ứng dụng web", "Linux", "Python"], pref: ["Docker"], summary: "Kiểm thử một ứng dụng web mẫu theo danh mục lỗ hổng phổ biến và viết báo cáo khắc phục." },
    { company: 8, status: "CLOSED", title: "Pipeline xử lý dữ liệu cảm biến IoT", position: "Data Engineer", tpl: "data", req: ["Python", "SQL", "Docker"], pref: ["PostgreSQL", "Linux"], summary: "Xây pipeline nhận, làm sạch và lưu dữ liệu cảm biến nhiệt độ từ 500 thiết bị." },
    { company: 9, status: "APPROVED", title: "Phân tích nghiệp vụ cho hệ thống đặt phòng", position: "Business Analyst", tpl: "short", req: ["Phân tích nghiệp vụ", "SQL", "Quản lý dự án"], pref: ["Figma"], summary: "Phân tích quy trình đặt phòng hiện tại và đề xuất yêu cầu cho hệ thống mới." },
];

interface ChallengeTemplate { title: string; position: string; tpl: CriteriaTemplate; req: string[]; pref: string[]; summary: string }
const CHALLENGE_TEMPLATES: ChallengeTemplate[] = [
    { title: "Xây dựng API quản lý đơn hàng", position: "Backend", tpl: "backend", req: ["Node.js", "REST API", "PostgreSQL"], pref: ["Redis", "Docker"], summary: "Thiết kế API tạo, cập nhật và tra cứu đơn hàng, bảo đảm không trừ kho hai lần khi có yêu cầu đồng thời." },
    { title: "Tối ưu chỉ mục và truy vấn chậm", position: "Backend", tpl: "backend", req: ["SQL", "PostgreSQL"], pref: ["Redis"], summary: "Phân tích kế hoạch thực thi của 10 truy vấn chậm nhất và đề xuất chỉ mục, cách viết lại truy vấn." },
    { title: "Dịch vụ xác thực JWT và phân quyền", position: "Backend", tpl: "backend", req: ["Java", "Spring Boot", "REST API"], pref: ["Docker", "PostgreSQL"], summary: "Xây dựng dịch vụ đăng nhập với access token ngắn hạn, refresh token và phân quyền theo vai trò." },
    { title: "Trang quản trị bán hàng", position: "Frontend", tpl: "frontend", req: ["React", "TypeScript", "Tailwind CSS"], pref: ["Next.js"], summary: "Dựng trang quản trị có bảng dữ liệu lọc, sắp xếp, phân trang và biểu mẫu thêm sản phẩm." },
    { title: "Cổng thông tin khách hàng responsive", position: "Frontend", tpl: "frontend", req: ["HTML/CSS", "JavaScript", "React"], pref: ["TypeScript", "Figma"], summary: "Giao diện tra cứu hợp đồng và hóa đơn, hiển thị tốt trên điện thoại và hỗ trợ bàn phím." },
    { title: "Bảng điều khiển phân tích doanh số", position: "Phân tích dữ liệu", tpl: "data", req: ["Python", "Pandas", "SQL"], pref: ["Power BI"], summary: "Tổng hợp dữ liệu bán hàng 12 tháng thành các chỉ số và biểu đồ trả lời câu hỏi của ban giám đốc." },
    { title: "Mô hình dự đoán khách hàng rời bỏ", position: "Data Scientist", tpl: "data", req: ["Python", "Machine Learning", "Pandas"], pref: ["SQL"], summary: "Xây mô hình dự đoán khách hàng có nguy cơ rời bỏ và đánh giá bằng thước đo phù hợp với dữ liệu mất cân bằng." },
    { title: "Phân loại văn bản phản hồi khách hàng", position: "AI Engineer", tpl: "data", req: ["Python", "NLP", "Machine Learning"], pref: ["FastAPI", "Docker"], summary: "Phân loại phản hồi tiếng Việt theo chủ đề và cảm xúc, đóng gói thành API đơn giản." },
    { title: "Nhận dạng sản phẩm từ ảnh", position: "AI Engineer", tpl: "data", req: ["Python", "Computer Vision", "Deep Learning"], pref: ["FastAPI"], summary: "Nhận dạng 20 nhóm sản phẩm từ ảnh chụp kệ hàng và báo cáo độ chính xác theo điều kiện ánh sáng." },
    { title: "Kiểm thử bảo mật API", position: "Security", tpl: "short", req: ["An toàn ứng dụng web", "REST API", "Linux"], pref: ["Python"], summary: "Kiểm thử một API mẫu trong môi trường phòng thí nghiệm và báo cáo lỗ hổng theo mức độ nghiêm trọng." },
    { title: "Tự động hóa pipeline triển khai", position: "DevOps", tpl: "short", req: ["CI/CD", "Docker", "Git"], pref: ["Kubernetes", "Linux"], summary: "Thiết lập pipeline build, kiểm thử và triển khai tự động cho một dịch vụ mẫu." },
    { title: "Giám sát hệ thống bằng container", position: "DevOps", tpl: "short", req: ["Docker", "Linux", "Kubernetes"], pref: ["AWS"], summary: "Dựng ngăn xếp giám sát và cảnh báo cho cụm container, mô tả cách đọc từng chỉ số." },
    { title: "Thiết kế giao diện ứng dụng di động", position: "UI/UX", tpl: "frontend", req: ["Figma", "UI/UX", "HTML/CSS"], pref: ["React"], summary: "Thiết kế luồng đặt lịch trên di động, có bản mẫu tương tác và kết quả kiểm thử với 5 người dùng." },
    { title: "Phân tích nghiệp vụ quy trình bán hàng", position: "Business Analyst", tpl: "short", req: ["Phân tích nghiệp vụ", "SQL", "Quản lý dự án"], pref: ["Figma"], summary: "Mô tả quy trình bán hàng hiện tại, chỉ ra điểm nghẽn và đề xuất yêu cầu cho hệ thống mới." },
    { title: "Tài liệu hóa API công khai", position: "Technical Writer", tpl: "short", req: ["Viết tài liệu kỹ thuật", "REST API", "Git"], pref: ["Phân tích nghiệp vụ"], summary: "Viết tài liệu tham chiếu và hướng dẫn nhanh cho bộ API công khai dành cho đối tác." },
    { title: "Dịch vụ xử lý hàng đợi tin nhắn", position: "Backend", tpl: "backend", req: ["Go", "Redis", "Docker"], pref: ["PostgreSQL"], summary: "Xây dịch vụ nhận và xử lý tin nhắn bất đồng bộ, có thử lại giới hạn và chống xử lý trùng." },
    { title: "Pipeline dữ liệu theo thời gian thực", position: "Data Engineer", tpl: "data", req: ["Python", "SQL", "Docker"], pref: ["PostgreSQL", "Linux"], summary: "Xây pipeline nhận, làm sạch và lưu sự kiện từ ứng dụng để phục vụ báo cáo gần thời gian thực." },
    { title: "Ứng dụng web thương mại điện tử mini", position: "Frontend", tpl: "frontend", req: ["Next.js", "TypeScript", "Tailwind CSS"], pref: ["React", "REST API"], summary: "Dựng luồng xem sản phẩm, giỏ hàng và thanh toán giả lập, tối ưu tốc độ tải trang." },
];
/** Trạng thái của 25 bài toán bổ sung (chỉ số 30 trở đi); nhiều bài CLOSED để có đủ kết quả, phỏng vấn và phúc tra. */
const EXTRA_CHALLENGE_STATUSES: ChallengeStatusKey[] = [
    "CLOSED", "OPEN", "CLOSED", "GRADING", "CLOSED", "CLOSED", "IN_PROGRESS", "CLOSED", "OPEN", "CLOSED", "CLOSED", "SCREENING", "CLOSED",
    "CLOSED", "APPROVED", "CLOSED", "CLOSED", "GRADING", "CLOSED", "OPEN", "PENDING_REVIEW", "CLOSED", "IN_PROGRESS", "CLOSED", "CHANGES_REQUESTED",
];
const VERIFIED_COMPANY_IDX = COMPANIES.flatMap((c, i) => (c.status === "VERIFIED" && i >= 10 ? [i] : []));
const EXTRA_CHALLENGES: ChallengeDef[] = EXTRA_CHALLENGE_STATUSES.map((status, k) => {
    const t = CHALLENGE_TEMPLATES[k % CHALLENGE_TEMPLATES.length]!;
    const company = VERIFIED_COMPANY_IDX[(k * 5) % VERIFIED_COMPANY_IDX.length]!;
    return { company, status, title: t.title + " — " + COMPANIES[company]!.name.replace(/^Công ty (TNHH|CP) /, ""), position: t.position, tpl: t.tpl, req: t.req, pref: t.pref, summary: t.summary };
});

/** 55 bài toán: 30 bài gốc + 25 bài bổ sung. */
export const CHALLENGES: ChallengeDef[] = [...BASE_CHALLENGES, ...EXTRA_CHALLENGES];

export const COMMENTS_HIGH = ["Giải pháp rõ ràng, mã sạch và có kiểm thử đầy đủ.", "Hoàn thành tốt, phần xử lý trường hợp biên được làm cẩn thận.", "Trình bày mạch lạc, lựa chọn kỹ thuật có lý do cụ thể."];
export const COMMENTS_MID = ["Đáp ứng phần lớn yêu cầu, cần bổ sung thêm kiểm thử.", "Hướng đi đúng nhưng một số chỗ chưa xử lý lỗi đầy đủ.", "Kết quả ổn, tài liệu còn sơ sài ở phần cài đặt."];
export const COMMENTS_LOW = ["Mới hoàn thành một phần yêu cầu, cần làm rõ cách tiếp cận.", "Thiếu kiểm thử và chưa giải thích được các lựa chọn thiết kế.", "Kết quả chưa đạt yêu cầu tối thiểu ở phần chính."];

export const REJECT_REASONS = ["Hồ sơ chưa thể hiện kinh nghiệm phù hợp với yêu cầu kỹ năng của bài toán.", "Thời gian rảnh mỗi tuần không đủ so với khối lượng công việc.", "Mô tả động cơ ứng tuyển quá chung chung, chưa nêu được điều muốn làm."];
export const MOTIVATIONS = [
    "Em đã làm một dự án có yêu cầu tương tự trên lớp và muốn thử với dữ liệu thật của doanh nghiệp.",
    "Bài toán đúng với hướng em đang học; em có thể dành khoảng 10 giờ mỗi tuần.",
    "Em muốn có phản hồi từ kỹ sư thực tế và bổ sung sản phẩm vào portfolio.",
    "Em từng dùng các công nghệ nêu trong đề bài và sẵn sàng học thêm phần còn thiếu.",
];
export const QUESTIONS = [
    { q: "Bài làm có được dùng dữ liệu mẫu do doanh nghiệp cung cấp không ạ?", a: "Có, dữ liệu mẫu đã ẩn danh sẽ được gửi cho các bạn được chọn vào vòng làm bài." },
    { q: "Em có thể nộp bằng ngôn ngữ khác ngoài các công nghệ liệt kê không?", a: "Được, nhưng cần ghi rõ lý do và hướng dẫn chạy; điểm không bị trừ vì ngôn ngữ." },
    { q: "Nhóm 2 bạn có được cùng làm một bài không ạ?", a: null },
];
