import type { ConditionsInput, RequiredSkill, StudentSkill } from "@/modules/matching/score";
import type { ChallengeSkillTextSource, ChallengeTextSource, ProfileTextSource, ProjectTextSource, SkillTextSource } from "@/modules/matching/text";

export interface LabeledProfile extends ProfileTextSource {
    id: string;
    domain: string;
    projects: ProjectTextSource[];
    skills: (SkillTextSource & StudentSkill)[];
    conditions: ConditionsInput["student"];
}

export interface LabeledChallenge extends ChallengeTextSource {
    id: string;
    domain: string;
    requiredSkills: RequiredSkill[];
    preferredSkills: RequiredSkill[];
    skillTexts: ChallengeSkillTextSource[];
    conditions: ConditionsInput["challenge"];
}

export interface LabeledMatchPair {
    id: string;
    fit: boolean;
    challenge: LabeledChallenge;
    profile: LabeledProfile;
}

const CHALLENGES: LabeledChallenge[] = [
    {
        id: "ch-fe",
        domain: "Web Frontend",
        title: "Xây dựng giao diện quản lý ứng viên bằng React và Next.js",
        context: "Nền tảng tuyển dụng nội bộ cần giao diện bảng dữ liệu lớn, lọc nhiều điều kiện và tối ưu render.",
        problem: "Trang danh sách hiện tại bị giật khi hiển thị 500 ứng viên và thiếu hỗ trợ bàn phím.",
        requirements: "Thành thạo React, TypeScript, Next.js App Router, Tailwind CSS và khả năng tối ưu hiệu năng DOM.",
        deliverables: "Mã nguồn component, kiểm thử UI cơ bản và báo cáo tối ưu.",
        requiredSkills: [
            { skillId: "react", name: "React", level: 4 },
            { skillId: "ts", name: "TypeScript", level: 4 },
        ],
        preferredSkills: [{ skillId: "nextjs", name: "Next.js", level: 3 }],
        skillTexts: [
            { name: "React", kind: "REQUIRED", level: 4 },
            { name: "TypeScript", kind: "REQUIRED", level: 4 },
            { name: "Next.js", kind: "PREFERRED", level: 3 },
        ],
        conditions: { majorIds: ["se", "it"], years: [3, 4], hoursPerWeek: 12, workMode: "HYBRID", location: "Hà Nội" },
    },
    {
        id: "ch-be",
        domain: "Web Backend",
        title: "Thiết kế API xử lý đơn ứng tuyển chịu tải cao với Node.js và PostgreSQL",
        context: "Hệ thống tuyển dụng cần xử lý đồng thời hàng trăm lượt ứng tuyển khi mở đợt tuyển thực tập.",
        problem: "Cần chống tranh chấp suất làm bài (race condition), tối ưu truy vấn và phân trang cursor.",
        requirements: "Kinh nghiệm Node.js, PostgreSQL, thiết kế transaction, index và Redis cache.",
        deliverables: "Service API, migration SQL và bộ test đồng thời.",
        requiredSkills: [
            { skillId: "nodejs", name: "Node.js", level: 4 },
            { skillId: "pg", name: "PostgreSQL", level: 4 },
        ],
        preferredSkills: [{ skillId: "redis", name: "Redis", level: 3 }],
        skillTexts: [
            { name: "Node.js", kind: "REQUIRED", level: 4 },
            { name: "PostgreSQL", kind: "REQUIRED", level: 4 },
            { name: "Redis", kind: "PREFERRED", level: 3 },
        ],
        conditions: { majorIds: ["se", "it"], years: [3, 4], hoursPerWeek: 15, workMode: "ONSITE", location: "Hà Nội" },
    },
    {
        id: "ch-de",
        domain: "Kỹ thuật dữ liệu",
        title: "Xây dựng pipeline ETL đồng bộ dữ liệu bán hàng với Python và Airflow",
        context: "Doanh nghiệp thương mại điện tử cần tổng hợp dữ liệu đơn hàng hằng đêm từ nhiều nguồn.",
        problem: "Báo cáo doanh thu hiện phải xuất thủ công từ nhiều file CSV và hay bị lệch dữ liệu.",
        requirements: "Sử dụng Python, SQL nâng cao, Apache Airflow và kiểm tra chất lượng dữ liệu tự động.",
        deliverables: "DAG Airflow, script biến đổi dữ liệu và tài liệu mô tả luồng.",
        requiredSkills: [
            { skillId: "python", name: "Python", level: 4 },
            { skillId: "sql", name: "SQL", level: 4 },
        ],
        preferredSkills: [{ skillId: "airflow", name: "Apache Airflow", level: 3 }],
        skillTexts: [
            { name: "Python", kind: "REQUIRED", level: 4 },
            { name: "SQL", kind: "REQUIRED", level: 4 },
            { name: "Apache Airflow", kind: "PREFERRED", level: 3 },
        ],
        conditions: { majorIds: ["ds", "it"], years: [3, 4], hoursPerWeek: 15, workMode: "HYBRID", location: "TP.HCM" },
    },
    {
        id: "ch-ml",
        domain: "AI / NLP",
        title: "Huấn luyện mô hình phân loại phản hồi khách hàng tiếng Việt",
        context: "Bộ phận CSKH nhận hàng nghìn bình luận mỗi ngày cần tự động gắn nhãn chủ đề và cảm xúc.",
        problem: "Dữ liệu tiếng Việt nhiều từ viết tắt, dấu câu không chuẩn gây sai số cao cho bộ lọc từ khóa.",
        requirements: "Thành thạo Python, PyTorch, thư viện Transformers và đánh giá F1-score theo từng lớp.",
        deliverables: "Notebook huấn luyện, script inference và báo cáo phân tích lỗi.",
        requiredSkills: [
            { skillId: "python", name: "Python", level: 4 },
            { skillId: "pytorch", name: "PyTorch", level: 4 },
        ],
        preferredSkills: [{ skillId: "hf", name: "Hugging Face Transformers", level: 3 }],
        skillTexts: [
            { name: "Python", kind: "REQUIRED", level: 4 },
            { name: "PyTorch", kind: "REQUIRED", level: 4 },
            { name: "Hugging Face Transformers", kind: "PREFERRED", level: 3 },
        ],
        conditions: { majorIds: ["ai", "ds"], years: [3, 4], hoursPerWeek: 16, workMode: "REMOTE", location: "" },
    },
    {
        id: "ch-flutter",
        domain: "Mobile Đa nền tảng",
        title: "Phát triển ứng dụng theo dõi lịch học và nhắc deadline bằng Flutter",
        context: "Sinh viên cần ứng dụng gọn nhẹ chạy cả Android và iOS để đồng bộ lịch bài tập.",
        problem: "Thông báo cục bộ hoạt động không ổn định khi ứng dụng ở chế độ nền.",
        requirements: "Thành thạo Flutter, Dart, tích hợp Firebase Cloud Messaging và lưu trữ cục bộ.",
        deliverables: "Mã nguồn Flutter, file APK thử nghiệm và hướng dẫn cấu hình.",
        requiredSkills: [
            { skillId: "flutter", name: "Flutter", level: 4 },
            { skillId: "dart", name: "Dart", level: 4 },
        ],
        preferredSkills: [{ skillId: "firebase", name: "Firebase", level: 3 }],
        skillTexts: [
            { name: "Flutter", kind: "REQUIRED", level: 4 },
            { name: "Dart", kind: "REQUIRED", level: 4 },
            { name: "Firebase", kind: "PREFERRED", level: 3 },
        ],
        conditions: { majorIds: ["se", "it"], years: [2, 3, 4], hoursPerWeek: 12, workMode: "REMOTE", location: "" },
    },
    {
        id: "ch-android",
        domain: "Mobile Android",
        title: "Xây dựng màn hình thanh toán QR nội bộ bằng Kotlin và Jetpack Compose",
        context: "Ứng dụng ví sinh viên cần luồng quét mã và xác nhận giao dịch mượt mà trên Android.",
        problem: "Giao diện XML cũ khó bảo trì và chậm khi chuyển trạng thái nhiều bước.",
        requirements: "Kinh nghiệm Kotlin, Jetpack Compose, kiến trúc MVVM và lưu cache với Room.",
        deliverables: "Module Compose hoàn chỉnh kèm unit test ViewModel.",
        requiredSkills: [
            { skillId: "kotlin", name: "Kotlin", level: 4 },
            { skillId: "compose", name: "Jetpack Compose", level: 3 },
        ],
        preferredSkills: [{ skillId: "room", name: "Android Room", level: 3 }],
        skillTexts: [
            { name: "Kotlin", kind: "REQUIRED", level: 4 },
            { name: "Jetpack Compose", kind: "REQUIRED", level: 3 },
            { name: "Android Room", kind: "PREFERRED", level: 3 },
        ],
        conditions: { majorIds: ["se", "it"], years: [3, 4], hoursPerWeek: 14, workMode: "ONSITE", location: "Hà Nội" },
    },
    {
        id: "ch-devops",
        domain: "DevOps / Cloud",
        title: "Tự động hóa triển khai cụm microservice lên Kubernetes với GitHub Actions",
        context: "Đội phát triển cần quy trình CI/CD tách môi trường staging và production an toàn.",
        problem: "Hiện tại kỹ sư vẫn build ảnh Docker thủ công và SSH vào máy chủ để khởi động lại.",
        requirements: "Thành thạo Docker, Kubernetes, Linux shell và thiết lập pipeline GitHub Actions.",
        deliverables: "Manifest Helm/K8s, workflow CI/CD và tài liệu rollback.",
        requiredSkills: [
            { skillId: "docker", name: "Docker", level: 4 },
            { skillId: "k8s", name: "Kubernetes", level: 3 },
        ],
        preferredSkills: [{ skillId: "linux", name: "Linux", level: 4 }],
        skillTexts: [
            { name: "Docker", kind: "REQUIRED", level: 4 },
            { name: "Kubernetes", kind: "REQUIRED", level: 3 },
            { name: "Linux", kind: "PREFERRED", level: 4 },
        ],
        conditions: { majorIds: ["it", "sec"], years: [3, 4], hoursPerWeek: 15, workMode: "HYBRID", location: "Hà Nội" },
    },
    {
        id: "ch-sec",
        domain: "An toàn thông tin",
        title: "Kiểm thử xâm nhập ứng dụng web theo chuẩn OWASP Top 10",
        context: "Cổng dịch vụ doanh nghiệp chuẩn bị ra mắt cần rà soát lỗ hổng phân quyền và injection.",
        problem: "Chưa có bộ kiểm tra tự động cho IDOR, XSS và cấu hình header bảo mật.",
        requirements: "Nắm vững OWASP Top 10, Burp Suite, phân tích lỗ hổng web và viết báo cáo khắc phục.",
        deliverables: "Báo cáo lỗ hổng kèm PoC tái hiện và khuyến nghị vá lỗi.",
        requiredSkills: [
            { skillId: "owasp", name: "OWASP", level: 4 },
            { skillId: "pentest", name: "Web Pentest", level: 4 },
        ],
        preferredSkills: [{ skillId: "burp", name: "Burp Suite", level: 3 }],
        skillTexts: [
            { name: "OWASP", kind: "REQUIRED", level: 4 },
            { name: "Web Pentest", kind: "REQUIRED", level: 4 },
            { name: "Burp Suite", kind: "PREFERRED", level: 3 },
        ],
        conditions: { majorIds: ["sec"], years: [3, 4], hoursPerWeek: 12, workMode: "ONSITE", location: "Hà Nội" },
    },
    {
        id: "ch-qa",
        domain: "Kiểm thử tự động",
        title: "Xây dựng bộ kiểm thử E2E cho luồng đặt hàng bằng Playwright",
        context: "Hệ thống thương mại điện tử thường phát sinh lỗi hồi quy giao diện sau mỗi lần phát hành.",
        problem: "Kiểm thử thủ công mất 2 ngày trước mỗi bản release và dễ sót trường hợp biên.",
        requirements: "Thành thạo Playwright, TypeScript, Page Object Model và tích hợp báo cáo test.",
        deliverables: "Bộ kịch bản E2E chạy ổn định trên CI và hướng dẫn chạy.",
        requiredSkills: [
            { skillId: "playwright", name: "Playwright", level: 4 },
            { skillId: "ts", name: "TypeScript", level: 3 },
        ],
        preferredSkills: [{ skillId: "api-test", name: "API Testing", level: 3 }],
        skillTexts: [
            { name: "Playwright", kind: "REQUIRED", level: 4 },
            { name: "TypeScript", kind: "REQUIRED", level: 3 },
            { name: "API Testing", kind: "PREFERRED", level: 3 },
        ],
        conditions: { majorIds: ["se", "it"], years: [3, 4], hoursPerWeek: 12, workMode: "REMOTE", location: "" },
    },
    {
        id: "ch-iot",
        domain: "Nhúng & IoT",
        title: "Lập trình firmware thu thập cảm biến môi trường trên ESP32 gửi MQTT",
        context: "Nhà kính thông minh cần đọc nhiệt độ, độ ẩm liên tục và gửi về broker trung tâm.",
        problem: "Thiết bị hay mất kết nối Wi-Fi và hao pin khi hoạt động liên tục.",
        requirements: "Thành thạo C/C++, lập trình vi điều khiển ESP32, giao thức MQTT và cơ chế deep-sleep.",
        deliverables: "Mã nguồn firmware C/C++, sơ đồ nối chân và log kiểm tra ổn định 24 giờ.",
        requiredSkills: [
            { skillId: "cpp", name: "C/C++", level: 4 },
            { skillId: "esp32", name: "ESP32", level: 4 },
        ],
        preferredSkills: [{ skillId: "mqtt", name: "MQTT", level: 3 }],
        skillTexts: [
            { name: "C/C++", kind: "REQUIRED", level: 4 },
            { name: "ESP32", kind: "REQUIRED", level: 4 },
            { name: "MQTT", kind: "PREFERRED", level: 3 },
        ],
        conditions: { majorIds: ["ce", "ee"], years: [3, 4], hoursPerWeek: 15, workMode: "ONSITE", location: "Hà Nội" },
    },
];

const PROFILES: LabeledProfile[] = [
    {
        id: "st-fe",
        domain: "Web Frontend",
        headline: "Sinh viên năm 4 chuyên sâu Frontend React và Next.js",
        bio: "Có 1 năm làm dự án web với React, TypeScript, Tailwind CSS và tối ưu Web Vitals.",
        goal: "Phát triển sự nghiệp kỹ sư Frontend xây dựng sản phẩm web mượt mà, chuẩn tiếp cận.",
        skills: [
            { skillId: "react", name: "React", level: 5, proven: true },
            { skillId: "ts", name: "TypeScript", level: 4, proven: true },
            { skillId: "nextjs", name: "Next.js", level: 4, proven: true },
        ],
        projects: [
            { kind: "PROJECT", title: "Cổng quản lý thực tập với Next.js", description: "Xây dựng bảng lọc đa điều kiện, ảo hóa danh sách 1000 dòng bằng React và TypeScript." },
            { kind: "EXPERIENCE", title: "Thực tập Frontend", issuer: "Công ty WebX", description: "Tối ưu tốc độ tải trang và hỗ trợ điều hướng bàn phím." },
        ],
        conditions: { majorId: "se", year: 4, hoursPerWeek: 20, location: "Hà Nội", openToRemote: true },
    },
    {
        id: "st-be",
        domain: "Web Backend",
        headline: "Sinh viên Backend Node.js và cơ sở dữ liệu PostgreSQL",
        bio: "Tập trung thiết kế REST API an toàn, transaction tránh race condition và tối ưu truy vấn SQL.",
        goal: "Trở thành kỹ sư Backend xử lý hệ thống giao dịch độ tin cậy cao.",
        skills: [
            { skillId: "nodejs", name: "Node.js", level: 5, proven: true },
            { skillId: "pg", name: "PostgreSQL", level: 4, proven: true },
            { skillId: "redis", name: "Redis", level: 4, proven: false },
        ],
        projects: [
            { kind: "PROJECT", title: "Hệ thống đặt vé sự kiện đồng thời cao", description: "Dùng Node.js, PostgreSQL SELECT FOR UPDATE và Redis rate limit chống quá số lượng vé." },
        ],
        conditions: { majorId: "se", year: 4, hoursPerWeek: 20, location: "Hà Nội", openToRemote: true },
    },
    {
        id: "st-de",
        domain: "Kỹ thuật dữ liệu",
        headline: "Sinh viên Khoa học dữ liệu định hướng Data Engineering",
        bio: "Thường xuyên viết pipeline Python, làm sạch dữ liệu lớn và tối ưu câu lệnh SQL phân tích.",
        goal: "Xây dựng kho dữ liệu và luồng ETL tự động phục vụ báo cáo doanh nghiệp.",
        skills: [
            { skillId: "python", name: "Python", level: 5, proven: true },
            { skillId: "sql", name: "SQL", level: 5, proven: true },
            { skillId: "airflow", name: "Apache Airflow", level: 4, proven: true },
        ],
        projects: [
            { kind: "PROJECT", title: "Pipeline tổng hợp đơn hàng bán lẻ bằng Airflow", description: "Thiết kế DAG Python đọc dữ liệu hàng ngày, kiểm tra thiếu bản ghi và nạp vào kho SQL." },
        ],
        conditions: { majorId: "ds", year: 4, hoursPerWeek: 18, location: "TP.HCM", openToRemote: true },
    },
    {
        id: "st-ml",
        domain: "AI / NLP",
        headline: "Sinh viên nghiên cứu xử lý ngôn ngữ tự nhiên tiếng Việt",
        bio: "Có kinh nghiệm fine-tune mô hình Transformer với PyTorch cho bài toán phân loại văn bản.",
        goal: "Ứng dụng học sâu và NLP vào bài toán phân tích ngôn ngữ thực tế.",
        skills: [
            { skillId: "python", name: "Python", level: 5, proven: true },
            { skillId: "pytorch", name: "PyTorch", level: 4, proven: true },
            { skillId: "hf", name: "Hugging Face Transformers", level: 4, proven: true },
        ],
        projects: [
            { kind: "PROJECT", title: "Phân loại sắc thái bình luận tiếng Việt với PhoBERT", description: "Huấn luyện mô hình PyTorch và Hugging Face Transformers đạt F1 0.89 trên tập kiểm thử." },
        ],
        conditions: { majorId: "ai", year: 4, hoursPerWeek: 20, location: "Hà Nội", openToRemote: true },
    },
    {
        id: "st-flutter",
        domain: "Mobile Đa nền tảng",
        headline: "Sinh viên phát triển ứng dụng di động Flutter",
        bio: "Đã xuất bản 2 ứng dụng cá nhân viết bằng Flutter và Dart tích hợp thông báo Firebase.",
        goal: "Phát triển ứng dụng di động đa nền tảng mượt mà, trải nghiệm tốt.",
        skills: [
            { skillId: "flutter", name: "Flutter", level: 5, proven: true },
            { skillId: "dart", name: "Dart", level: 4, proven: true },
            { skillId: "firebase", name: "Firebase", level: 4, proven: false },
        ],
        projects: [
            { kind: "PROJECT", title: "Ứng dụng nhắc lịch học tập sinh viên", description: "Xây dựng bằng Flutter, Dart, Firebase Messaging và đồng bộ ngoại tuyến." },
        ],
        conditions: { majorId: "se", year: 3, hoursPerWeek: 16, location: "Đà Nẵng", openToRemote: true },
    },
    {
        id: "st-android",
        domain: "Mobile Android",
        headline: "Sinh viên lập trình Android Kotlin và Jetpack Compose",
        bio: "Yêu thích phát triển ứng dụng Android thuần với kiến trúc MVVM và cơ sở dữ liệu Room.",
        goal: "Trở thành kỹ sư Android xây dựng sản phẩm tài chính cá nhân.",
        skills: [
            { skillId: "kotlin", name: "Kotlin", level: 5, proven: true },
            { skillId: "compose", name: "Jetpack Compose", level: 4, proven: true },
            { skillId: "room", name: "Android Room", level: 4, proven: true },
        ],
        projects: [
            { kind: "PROJECT", title: "Ứng dụng quản lý chi tiêu cá nhân Android", description: "Viết bằng Kotlin, Jetpack Compose, lưu giao dịch cục bộ qua Android Room." },
        ],
        conditions: { majorId: "se", year: 4, hoursPerWeek: 20, location: "Hà Nội", openToRemote: false },
    },
    {
        id: "st-devops",
        domain: "DevOps / Cloud",
        headline: "Sinh viên định hướng DevOps, Docker và Kubernetes",
        bio: "Quản trị máy chủ Linux, đóng gói Docker multi-stage và thiết lập CI/CD qua GitHub Actions.",
        goal: "Vận hành hạ tầng cloud ổn định, tự động hóa hoàn toàn quy trình phát hành.",
        skills: [
            { skillId: "docker", name: "Docker", level: 5, proven: true },
            { skillId: "k8s", name: "Kubernetes", level: 4, proven: true },
            { skillId: "linux", name: "Linux", level: 4, proven: true },
        ],
        projects: [
            { kind: "PROJECT", title: "Triển khai cụm microservice trên Kubernetes", description: "Viết manifest K8s, cấu hình Docker image distroless và pipeline GitHub Actions." },
        ],
        conditions: { majorId: "it", year: 4, hoursPerWeek: 20, location: "Hà Nội", openToRemote: true },
    },
    {
        id: "st-sec",
        domain: "An toàn thông tin",
        headline: "Sinh viên An toàn thông tin chuyên kiểm thử bảo mật web",
        bio: "Tham gia nhiều giải CTF mảng Web Security, thành thạo rà soát lỗ hổng OWASP với Burp Suite.",
        goal: "Trở thành chuyên viên đánh giá an toàn ứng dụng web (AppSec / Pentester).",
        skills: [
            { skillId: "owasp", name: "OWASP", level: 5, proven: true },
            { skillId: "pentest", name: "Web Pentest", level: 4, proven: true },
            { skillId: "burp", name: "Burp Suite", level: 4, proven: true },
        ],
        projects: [
            { kind: "PROJECT", title: "Đánh giá bảo mật cổng thông tin sinh viên", description: "Phát hiện và viết PoC các lỗi IDOR, XSS theo OWASP Top 10 bằng Burp Suite." },
        ],
        conditions: { majorId: "sec", year: 4, hoursPerWeek: 18, location: "Hà Nội", openToRemote: false },
    },
    {
        id: "st-qa",
        domain: "Kiểm thử tự động",
        headline: "Sinh viên kiểm thử phần mềm tự động với Playwright",
        bio: "Có kinh nghiệm viết kịch bản E2E bằng Playwright và TypeScript, kiểm thử API tự động.",
        goal: "Đảm bảo chất lượng phần mềm thông qua hệ thống kiểm thử tự động tin cậy.",
        skills: [
            { skillId: "playwright", name: "Playwright", level: 5, proven: true },
            { skillId: "ts", name: "TypeScript", level: 4, proven: true },
            { skillId: "api-test", name: "API Testing", level: 4, proven: false },
        ],
        projects: [
            { kind: "PROJECT", title: "Bộ test E2E giỏ hàng và thanh toán", description: "Áp dụng Page Object Model trên Playwright và TypeScript, chạy song song trên GitHub Actions." },
        ],
        conditions: { majorId: "se", year: 3, hoursPerWeek: 15, location: "Hà Nội", openToRemote: true },
    },
    {
        id: "st-iot",
        domain: "Nhúng & IoT",
        headline: "Sinh viên Kỹ thuật máy tính chuyên lập trình nhúng ESP32",
        bio: "Thành thạo C/C++, thiết kế mạch cảm biến và truyền dữ liệu qua giao thức MQTT.",
        goal: "Phát triển thiết bị IoT công nghiệp tiết kiệm năng lượng và kết nối bền vững.",
        skills: [
            { skillId: "cpp", name: "C/C++", level: 5, proven: true },
            { skillId: "esp32", name: "ESP32", level: 5, proven: true },
            { skillId: "mqtt", name: "MQTT", level: 4, proven: true },
        ],
        projects: [
            { kind: "PROJECT", title: "Trạm quan trắc nông nghiệp thông minh ESP32", description: "Lập trình C/C++ đọc cảm biến độ ẩm, gửi gói tin MQTT và tối ưu chế độ ngủ sâu." },
        ],
        conditions: { majorId: "ce", year: 4, hoursPerWeek: 20, location: "Hà Nội", openToRemote: false },
    },
];

// Ánh xạ 1-1 lệch hoàn toàn lĩnh vực để mọi cặp đều có đối chứng cùng bài toán và cùng hồ sơ.
const MISMATCH_PROFILE_INDEX = [9, 5, 0, 4, 7, 2, 3, 8, 6, 1] as const;

export const LABELED_PAIRS: LabeledMatchPair[] = [
    ...CHALLENGES.map((challenge, i) => ({
        id: `fit-${i + 1}`,
        fit: true,
        challenge,
        profile: PROFILES[i]!,
    })),
    ...CHALLENGES.map((challenge, i) => ({
        id: `mismatch-${i + 1}`,
        fit: false,
        challenge,
        profile: PROFILES[MISMATCH_PROFILE_INDEX[i]!]!,
    })),
];
