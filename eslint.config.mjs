import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
    ...nextVitals,
    ...nextTs,
    {
        rules: {
            // Mẫu "đọc giá trị trình duyệt sau khi mount" (theme, media query, localStorage) là hợp lệ để tránh lệch HTML server/client.
            "react-hooks/set-state-in-effect": "off",
            "@typescript-eslint/no-unused-vars": [
                "warn",
                {
                    argsIgnorePattern: "^_",
                    varsIgnorePattern: "^_",
                    caughtErrorsIgnorePattern: "^_",
                },
            ],
        },
    },
    globalIgnores([
        ".next/**",
        "out/**",
        "build/**",
        "next-env.d.ts",
        "node_modules/**",
        "drizzle/**",
        "src/components/base/**",
        "src/components/application/**",
        "src/components/foundations/**",
        "src/components/marketing/**",
        "src/components/shared-assets/**",
    ]),
]);

export default eslintConfig;
