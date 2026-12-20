/** Tên sản phẩm đặt ở một nơi để đổi được qua biến môi trường. */
export const brand = {
    name: "PTIT Student JobConnect",
    short: process.env.NEXT_PUBLIC_APP_NAME || "JobConnect",
    /** Logo PTIT (Học viện) và logo sản phẩm JobConnect, đặt trong public/brand. */
    logoPath: "/brand/ptit-logo.png",
    productLogoPath: "/brand/jobconnect-logo.webp",
    disclaimer: "Đồ án môn Quản lý dự án phần mềm, không phải trang chính thức của Học viện",
} as const;
