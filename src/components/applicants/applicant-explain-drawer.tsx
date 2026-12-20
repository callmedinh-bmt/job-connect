"use client";

import { useEffect, useState } from "react";
import { SlideoutMenu } from "@/components/application/slideout-menus/slideout-menu";
import { ErrorState } from "@/components/shared/error-state";
import { CardSkeleton } from "@/components/shared/skeletons";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { AiExplainContent } from "./ai-explain-content";
import type { ApplicantItem, SerializedMatchExplain } from "./types";

export interface ApplicantExplainDrawerProps {
    challengeId: string;
    applicant: ApplicantItem | null;
    onClose: () => void;
}

interface FetchState {
    key: string;
    data: SerializedMatchExplain | null;
    error: string | null;
}

export function ApplicantExplainDrawer({ challengeId, applicant, onClose }: ApplicantExplainDrawerProps) {
    const [retryTick, setRetryTick] = useState(0);
    const [state, setState] = useState<FetchState>({ key: "", data: null, error: null });

    const requestKey = applicant ? `${challengeId}:${applicant.studentId}:${retryTick}` : "";

    useEffect(() => {
        if (!applicant || !requestKey) return;
        let cancelled = false;
        const cId = challengeId;
        const sId = applicant.studentId;

        apiFetch<SerializedMatchExplain>(
            `/api/v1/matching/explain?challengeId=${encodeURIComponent(cId)}&studentId=${encodeURIComponent(sId)}`,
        )
            .then((res) => {
                if (!cancelled) setState({ key: requestKey, data: res, error: null });
            })
            .catch((err) => {
                if (!cancelled) setState({ key: requestKey, data: null, error: describeError(err) });
            });

        return () => {
            cancelled = true;
        };
    }, [applicant, challengeId, requestKey]);

    const loading = Boolean(applicant) && state.key !== requestKey;
    const data = state.key === requestKey ? state.data : null;
    const error = state.key === requestKey ? state.error : null;

    return (
        <SlideoutMenu
            isOpen={Boolean(applicant)}
            onOpenChange={(open) => !open && onClose()}
            isDismissable
            className="max-w-xl"
        >
            <SlideoutMenu.Header onClose={onClose} className="border-b border-secondary pb-4">
                <div className="flex flex-col gap-1 pr-8">
                    <h2 className="text-lg font-semibold text-primary">
                        Giải thích điểm AI gợi ý
                    </h2>
                    <p className="text-sm text-tertiary">
                        {applicant?.student.fullName ?? ""}
                        {applicant?.student.studentCode ? ` (${applicant.student.studentCode})` : ""}
                    </p>
                </div>
            </SlideoutMenu.Header>

            <SlideoutMenu.Content className="py-5">
                {loading ? (
                    <div className="flex flex-col gap-4">
                        <CardSkeleton />
                        <CardSkeleton />
                    </div>
                ) : error ? (
                    <ErrorState
                        title="Không tải được giải thích điểm AI"
                        message={error}
                        onRetry={() => setRetryTick((t) => t + 1)}
                    />
                ) : data && applicant ? (
                    <AiExplainContent
                        challengeId={challengeId}
                        studentId={applicant.studentId}
                        data={data}
                        workScore={applicant.workScore}
                    />
                ) : null}
            </SlideoutMenu.Content>
        </SlideoutMenu>
    );
}
