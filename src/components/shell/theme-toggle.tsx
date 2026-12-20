"use client";

import { Moon01, Sun } from "@untitledui/icons";
import { useEffect, useState } from "react";
import { ButtonUtility } from "@/components/base/buttons/button-utility";
import { useTheme } from "@/providers/theme";

export function ThemeToggle() {
    const { resolvedTheme, setTheme } = useTheme();
    // Chỉ biết theme thật sau khi mount, tránh lệch HTML giữa server và client.
    const [mounted, setMounted] = useState(false);
    useEffect(() => setMounted(true), []);

    const isDark = mounted && resolvedTheme === "dark";
    return (
        <ButtonUtility
            size="sm"
            color="tertiary"
            icon={isDark ? Sun : Moon01}
            tooltip={isDark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
            aria-label={isDark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
            onClick={() => setTheme(isDark ? "light" : "dark")}
        />
    );
}
