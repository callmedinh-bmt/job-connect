import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { buildChallengeText, buildProfileText, hashContent } from "./text";

describe("buildProfileText & hashContent", () => {
    const baseProjects = [
        {
            kind: "PROJECT" as const,
            title: "Hệ thống đặt lịch khám",
            description: "Xây dựng API với Node.js và PostgreSQL",
            skillNames: ["Node.js", "PostgreSQL"],
        },
        {
            kind: "EXPERIENCE" as const,
            title: "Thực tập Backend",
            issuer: "Công ty ABC",
            description: "Tối ưu truy vấn và cache Redis",
        },
    ];
    const baseSkills = [
        { name: "TypeScript", level: 4, proven: true },
        { name: "PostgreSQL", level: 3, proven: false },
    ];

    it("loại bỏ hoàn toàn thông tin nhạy cảm (tên, ảnh, giới tính, ngày sinh, quê quán, dân tộc, tôn giáo, sức khỏe, GPA, email, SĐT)", () => {
        const profileA = {
            headline: "Sinh viên năm 3 Backend",
            bio: "Yêu thích hệ thống phân tán",
            goal: "Trở thành kỹ sư phần mềm",
            name: "Nguyễn Văn A",
            fullName: "Nguyễn Văn A",
            image: "https://cdn.example.com/a.jpg",
            avatar: "a.jpg",
            gender: "Nam",
            dateOfBirth: "2003-01-15",
            hometown: "Hà Nội",
            ethnicity: "Kinh",
            religion: "Không",
            healthStatus: "Tốt",
            gpa: "3.90",
            email: "a@ptit.edu.vn",
            phone: "0912345678",
            studentCode: "B21DCCN001",
        };
        const profileB = {
            headline: "Sinh viên năm 3 Backend",
            bio: "Yêu thích hệ thống phân tán",
            goal: "Trở thành kỹ sư phần mềm",
            name: "Trần Thị B",
            fullName: "Trần Thị B",
            image: "https://cdn.example.com/b.png",
            avatar: "b.png",
            gender: "Nữ",
            dateOfBirth: "2004-11-20",
            hometown: "Đà Nẵng",
            ethnicity: "Tày",
            religion: "Phật giáo",
            healthStatus: "Khá",
            gpa: "2.10",
            email: "b@ptit.edu.vn",
            phone: "0987654321",
            studentCode: "B21DCCN999",
        };

        const textA = buildProfileText(profileA, baseProjects, baseSkills);
        const textB = buildProfileText(profileB, baseProjects, baseSkills);

        expect(textA).toBe(textB);
        expect(hashContent(textA)).toBe(hashContent(textB));
        expect(textA).not.toContain("Nguyễn Văn A");
        expect(textA).not.toContain("3.90");
        expect(textA).not.toContain("0912345678");
        expect(textA).not.toContain("a@ptit.edu.vn");
    });

    it("buildChallengeText gồm tiêu đề, bối cảnh, vấn đề, yêu cầu, sản phẩm", () => {
        const text = buildChallengeText({
            title: "Tối ưu truy vấn báo cáo",
            context: "Hệ thống bán lẻ có 10 triệu đơn hàng",
            problem: "Truy vấn tổng hợp mất 15 giây",
            requirements: "PostgreSQL, đánh index, phân trang cursor",
            deliverables: "Báo cáo benchmark và migration SQL",
        });

        expect(text).toContain("Tối ưu truy vấn báo cáo");
        expect(text).toContain("10 triệu đơn hàng");
        expect(text).toContain("mất 15 giây");
        expect(text).toContain("đánh index");
        expect(text).toContain("migration SQL");
    });

    it("property: thay đổi mọi trường PII hoặc đảo thứ tự kỹ năng/dự án không làm đổi text hay hash", async () => {
        const piiArb = fc.record({
            name: fc.string(),
            fullName: fc.string(),
            image: fc.string(),
            gender: fc.constantFrom("Nam", "Nữ", "Khác"),
            dateOfBirth: fc.string(),
            hometown: fc.string(),
            ethnicity: fc.string(),
            religion: fc.string(),
            health: fc.string(),
            gpa: fc.double({ min: 0, max: 4, noNaN: true }).map((v) => v.toFixed(2)),
            email: fc.emailAddress(),
            phone: fc.string(),
        });

        await fc.assert(
            fc.property(
                fc.string({ minLength: 1, maxLength: 60 }),
                fc.string({ minLength: 1, maxLength: 120 }),
                fc.string({ minLength: 1, maxLength: 120 }),
                piiArb,
                piiArb,
                (headline, bio, goal, pii1, pii2) => {
                    const t1 = buildProfileText({ headline, bio, goal, ...pii1 }, baseProjects, baseSkills);
                    const t2 = buildProfileText(
                        { headline, bio, goal, ...pii2 },
                        [...baseProjects].reverse(),
                        [...baseSkills].reverse(),
                    );
                    expect(t1).toBe(t2);
                    expect(hashContent(t1)).toBe(hashContent(t2));
                    expect(hashContent(t1)).toMatch(/^[0-9a-f]{64}$/);
                },
            ),
        );
    });
});
