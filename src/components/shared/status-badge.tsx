"use client";

import { AlertCircle, AlertTriangle, CheckCircle, Circle, Clock, XCircle } from "@untitledui/icons";
import { BadgeWithIcon } from "@/components/base/badges/badges";
import type { IconComponentType } from "@/components/base/badges/badge-types";
import {
    APPEAL_STATUS_LABEL,
    APPLICATION_STATUS_LABEL,
    CHALLENGE_STATUS_LABEL,
    COMPANY_STATUS_LABEL,
    INTERVIEW_STATUS_LABEL,
    type BadgeColor,
    type LabelInfo,
} from "@/modules/common/labels";

export const STATUS_KIND_MAP: Record<string, Record<string, LabelInfo>> = {
    challenge: CHALLENGE_STATUS_LABEL,
    application: APPLICATION_STATUS_LABEL,
    company: COMPANY_STATUS_LABEL,
    appeal: APPEAL_STATUS_LABEL,
    interview: INTERVIEW_STATUS_LABEL,
};

export type StatusKind = "challenge" | "application" | "company" | "appeal" | "interview";

// Biểu tượng đi kèm màu để không chỉ phân biệt bằng màu.
const ICON_BY_COLOR: Record<BadgeColor, IconComponentType> = {
    success: CheckCircle,
    error: XCircle,
    warning: Clock,
    orange: AlertTriangle,
    brand: AlertCircle,
    blue: Circle,
    indigo: Circle,
    purple: Circle,
    gray: Circle,
};

export interface StatusBadgeProps {
    kind: StatusKind;
    status: string;
    size?: "sm" | "md" | "lg";
}

export function StatusBadge({ kind, status, size = "md" }: StatusBadgeProps) {
    const info = STATUS_KIND_MAP[kind]?.[status];
    if (!info) return <BadgeWithIcon color="gray" size={size} iconLeading={Circle}>{status}</BadgeWithIcon>;
    return (
        <BadgeWithIcon color={info.color} size={size} iconLeading={ICON_BY_COLOR[info.color]}>
            {info.label}
        </BadgeWithIcon>
    );
}
