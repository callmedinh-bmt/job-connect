import type { Metadata } from "next";
import { VerifyEmailView } from "@/components/auth/verify-email-view";

export const metadata: Metadata = {
    title: "Xác minh email",
};

function firstParam(value: string | string[] | undefined): string | null {
    if (Array.isArray(value)) return value[0] ?? null;
    return value ?? null;
}

export default async function VerifyEmailPage({
    searchParams,
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const params = await searchParams;
    return (
        <VerifyEmailView
            token={firstParam(params.token)}
            email={firstParam(params.email)}
            errorCode={firstParam(params.error)}
        />
    );
}
