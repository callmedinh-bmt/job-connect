import type { FC } from "react";
import {
    Award01,
    BarChart01,
    Bell01,
    Bookmark,
    Briefcase01,
    Building07,
    Calendar,
    CheckVerified02,
    Eye,
    FileCheck02,
    GraduationHat01,
    HomeLine,
    PlusCircle,
    RefreshCcw01,
    Settings01,
    Stars02,
    User01,
    Users01,
} from "@untitledui/icons";
import type { UserRole } from "@/modules/common/enums";

export type NavIcon = FC<{ className?: string }>;

export interface NavItem {
    label: string;
    href: string;
    icon: NavIcon;
}

export interface RoleNav {
    items: NavItem[];
    /** Trang chủ của vai trò, dùng cho logo và breadcrumb. */
    home: string;
    notificationsHref: string;
    /** Đích của ô tìm nhanh ở topbar (nhận tham số ?q=). */
    searchHref: string;
    searchPlaceholder: string;
    /** Trang cài đặt/hồ sơ trong menu tài khoản. */
    accountHref: string;
    accountLabel: string;
}

export const NAV_BY_ROLE: Record<UserRole, RoleNav> = {
    STUDENT: {
        home: "/student",
        notificationsHref: "/student/notifications",
        searchHref: "/student/challenges",
        searchPlaceholder: "Tìm bài toán",
        accountHref: "/student/settings",
        accountLabel: "Cài đặt",
        items: [
            { label: "Tổng quan", href: "/student", icon: HomeLine },
            { label: "Bài toán", href: "/student/challenges", icon: Briefcase01 },
            { label: "Hồ sơ", href: "/student/profile", icon: User01 },
            { label: "Đơn của tôi", href: "/student/applications", icon: FileCheck02 },
            { label: "Kết quả", href: "/student/results", icon: Award01 },
            { label: "Phỏng vấn", href: "/student/interviews", icon: Calendar },
            { label: "Đã lưu", href: "/student/saved", icon: Bookmark },
            { label: "Thông báo", href: "/student/notifications", icon: Bell01 },
            { label: "Cài đặt", href: "/student/settings", icon: Settings01 },
        ],
    },
    COMPANY: {
        home: "/company",
        notificationsHref: "/company/notifications",
        searchHref: "/company/challenges",
        searchPlaceholder: "Tìm bài toán của công ty",
        accountHref: "/company/profile",
        accountLabel: "Hồ sơ doanh nghiệp",
        items: [
            { label: "Tổng quan", href: "/company", icon: HomeLine },
            { label: "Bài toán", href: "/company/challenges", icon: Briefcase01 },
            { label: "Tạo bài toán", href: "/company/challenges/new", icon: PlusCircle },
            { label: "Báo cáo", href: "/company/reports", icon: BarChart01 },
            { label: "Hồ sơ doanh nghiệp", href: "/company/profile", icon: Building07 },
            { label: "Thành viên", href: "/company/members", icon: Users01 },
            { label: "Thông báo", href: "/company/notifications", icon: Bell01 },
        ],
    },
    SCHOOL: {
        home: "/school",
        notificationsHref: "/school/notifications",
        searchHref: "/school/reviews",
        searchPlaceholder: "Tìm bài toán cần duyệt",
        accountHref: "/school/admin",
        accountLabel: "Quản trị",
        items: [
            { label: "Tổng quan", href: "/school", icon: HomeLine },
            { label: "Duyệt bài toán", href: "/school/reviews", icon: CheckVerified02 },
            { label: "Doanh nghiệp", href: "/school/companies", icon: Building07 },
            { label: "Sinh viên", href: "/school/students", icon: GraduationHat01 },
            { label: "Giám sát", href: "/school/monitoring", icon: Eye },
            { label: "Phúc tra", href: "/school/appeals", icon: RefreshCcw01 },
            { label: "Giám sát AI", href: "/school/ai", icon: Stars02 },
            { label: "Báo cáo", href: "/school/reports", icon: BarChart01 },
            { label: "Quản trị", href: "/school/admin", icon: Settings01 },
        ],
    },
};

/** Mục menu đang chọn: khớp đường dẫn dài nhất (để /company/challenges/new không làm sáng cả "Bài toán"). */
export function findActiveItem(items: NavItem[], pathname: string): NavItem | undefined {
    return items
        .filter((i) => pathname === i.href || pathname.startsWith(`${i.href}/`))
        .sort((a, b) => b.href.length - a.href.length)[0];
}
