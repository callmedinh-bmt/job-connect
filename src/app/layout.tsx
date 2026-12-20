import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "@/components/shared/toast";
import { RouteProvider } from "@/providers/router-provider";
import { Theme } from "@/providers/theme";
import { THEME_INIT_SCRIPT } from "@/providers/theme-script";
import "@/styles/globals.css";
import { cx } from "@/utils/cx";

const inter = Inter({
    subsets: ["latin", "vietnamese"],
    display: "swap",
    variable: "--font-inter",
});

export const metadata: Metadata = {
    title: { default: "JobConnect", template: "%s · JobConnect" },
    description: "Nền tảng kết nối sinh viên PTIT với doanh nghiệp qua các bài toán thực tế.",
};

export const viewport: Viewport = {
    themeColor: "#c8102e",
    colorScheme: "light dark",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="vi" suppressHydrationWarning>
            <head>
                <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
            </head>
            <body className={cx(inter.variable, "bg-primary antialiased")}>
                <a
                    href="#main"
                    className="sr-only rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-brand-secondary shadow-lg ring-1 ring-secondary focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70]"
                >
                    Bỏ qua đến nội dung
                </a>
                <RouteProvider>
                    <Theme>
                        <Toaster>{children}</Toaster>
                    </Theme>
                </RouteProvider>
            </body>
        </html>
    );
}
