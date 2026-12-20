"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

type Theme = "light" | "dark" | "system";

const STORAGE_KEY = "theme";
const CLASS_BY_THEME = { light: "light-mode", dark: "dark-mode" } as const;

interface ThemeContextValue {
    theme: Theme;
    resolvedTheme: "light" | "dark";
    setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const systemPrefersDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;

function applyTheme(theme: Theme): "light" | "dark" {
    const resolved = theme === "system" ? (systemPrefersDark() ? "dark" : "light") : theme;
    const list = document.documentElement.classList;
    list.remove(CLASS_BY_THEME.light, CLASS_BY_THEME.dark);
    list.add(CLASS_BY_THEME[resolved]);
    return resolved;
}

export function Theme({ children }: { children: React.ReactNode }) {
    const [theme, setThemeState] = useState<Theme>("system");
    const [resolvedTheme, setResolved] = useState<"light" | "dark">("light");

    useEffect(() => {
        const stored = (localStorage.getItem(STORAGE_KEY) as Theme | null) ?? "system";
        setThemeState(stored);
        setResolved(applyTheme(stored));
        const media = window.matchMedia("(prefers-color-scheme: dark)");
        const onChange = () => {
            const current = (localStorage.getItem(STORAGE_KEY) as Theme | null) ?? "system";
            if (current === "system") setResolved(applyTheme("system"));
        };
        media.addEventListener("change", onChange);
        return () => media.removeEventListener("change", onChange);
    }, []);

    const setTheme = useCallback((next: Theme) => {
        localStorage.setItem(STORAGE_KEY, next);
        setThemeState(next);
        setResolved(applyTheme(next));
    }, []);

    const value = useMemo(() => ({ theme, resolvedTheme, setTheme }), [theme, resolvedTheme, setTheme]);
    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
    const ctx = useContext(ThemeContext);
    if (!ctx) throw new Error("useTheme phải được dùng bên trong <Theme>");
    return ctx;
}
