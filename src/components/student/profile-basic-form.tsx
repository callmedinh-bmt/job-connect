"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, RefreshCcw01, Save01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { TextArea } from "@/components/base/textarea/textarea";
import { Toggle } from "@/components/base/toggle/toggle";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter, FormSection } from "@/components/shared/form-section";
import { useToast } from "@/components/shared/toast";
import { describeError, useApiMutation } from "@/components/shared/use-api";
import type { ProfileCatalogData, StudentProfileData } from "./profile-types";

interface BasicFormValues {
    name: string;
    headline: string;
    bio: string;
    phone: string;
    schoolId: string;
    facultyId: string;
    majorId: string;
    studentCode: string;
    yearOfStudy: string;
    gpa: string;
    goal: string;
    hoursPerWeek: string;
    preferredLocation: string;
    openToRemote: boolean;
    githubUrl: string;
    linkedinUrl: string;
}

function toFormValues(p: StudentProfileData): BasicFormValues {
    return {
        name: p.name ?? "",
        headline: p.headline ?? "",
        bio: p.bio ?? "",
        phone: p.phone ?? "",
        schoolId: p.schoolId ?? "",
        facultyId: p.facultyId ?? "",
        majorId: p.majorId ?? "",
        studentCode: p.studentCode ?? "",
        yearOfStudy: p.yearOfStudy != null ? String(p.yearOfStudy) : "",
        gpa: p.gpa ?? "",
        goal: p.goal ?? "",
        hoursPerWeek: p.hoursPerWeek != null ? String(p.hoursPerWeek) : "",
        preferredLocation: p.preferredLocation ?? "",
        openToRemote: p.openToRemote,
        githubUrl: p.githubUrl ?? "",
        linkedinUrl: p.linkedinUrl ?? "",
    };
}

function isSameValues(a: BasicFormValues, b: BasicFormValues): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

export function ProfileBasicForm({
    profile,
    catalog,
}: {
    profile: StudentProfileData;
    catalog: ProfileCatalogData;
}) {
    const router = useRouter();
    const toast = useToast();
    const draftKey = `jobconnect:draft:student-profile:${profile.id}`;
    const baseline = useMemo(() => toFormValues(profile), [profile]);

    const [values, setValues] = useState<BasicFormValues>(baseline);
    const [draftRestored, setDraftRestored] = useState(false);
    const [clientErrors, setClientErrors] = useState<Record<string, string>>({});

    const mutation = useApiMutation<Record<string, unknown>, StudentProfileData>("/api/v1/student/profile", "PATCH");

    // Khôi phục bản nháp lưu cục bộ sau hydration nếu có thay đổi chưa lưu
    useEffect(() => {
        const timer = window.setTimeout(() => {
            try {
                const raw = window.localStorage.getItem(draftKey);
                if (!raw) return;
                const parsed = JSON.parse(raw) as Partial<BasicFormValues>;
                const merged = { ...baseline, ...parsed };
                if (!isSameValues(merged, baseline)) {
                    setValues(merged);
                    setDraftRestored(true);
                }
            } catch {
                // Bỏ qua nếu localStorage không đọc được
            }
        }, 0);
        return () => window.clearTimeout(timer);
    }, [baseline, draftKey]);

    const isDirty = !isSameValues(values, baseline);

    // Tự lưu nháp khi form có thay đổi
    useEffect(() => {
        try {
            if (isDirty) {
                window.localStorage.setItem(draftKey, JSON.stringify(values));
            } else {
                window.localStorage.removeItem(draftKey);
            }
        } catch {
            // Bỏ qua giới hạn storage
        }
    }, [draftKey, isDirty, values]);

    const filteredFaculties = useMemo(() => {
        if (!values.schoolId) return catalog.faculties;
        return catalog.faculties.filter((f) => f.schoolId === values.schoolId);
    }, [catalog.faculties, values.schoolId]);

    const filteredMajors = useMemo(() => {
        if (!values.facultyId) return catalog.majors;
        return catalog.majors.filter((m) => m.facultyId === values.facultyId);
    }, [catalog.majors, values.facultyId]);

    const errors = { ...mutation.fieldErrors, ...clientErrors };

    const updateField = <K extends keyof BasicFormValues>(key: K, val: BasicFormValues[K]) => {
        setValues((prev) => ({ ...prev, [key]: val }));
        if (clientErrors[key]) {
            setClientErrors((prev) => {
                const next = { ...prev };
                delete next[key];
                return next;
            });
        }
    };

    const handleDiscardDraft = () => {
        setValues(baseline);
        setDraftRestored(false);
        setClientErrors({});
        mutation.reset();
        try {
            window.localStorage.removeItem(draftKey);
        } catch {
            // Bỏ qua
        }
        toast.info("Đã khôi phục dữ liệu đã lưu gần nhất.");
    };

    const validateClient = (): boolean => {
        const next: Record<string, string> = {};
        if (values.name.trim().length < 2) next.name = "Họ tên tối thiểu 2 ký tự.";
        if (values.phone.trim() && values.phone.trim().length < 6) next.phone = "Số điện thoại tối thiểu 6 ký tự.";
        if (values.gpa.trim()) {
            const g = Number(values.gpa);
            if (Number.isNaN(g) || g < 0 || g > 4) next.gpa = "GPA phải nằm trong khoảng 0 đến 4.";
        }
        if (values.hoursPerWeek.trim()) {
            const h = Number(values.hoursPerWeek);
            if (!Number.isInteger(h) || h < 0 || h > 80) next.hoursPerWeek = "Số giờ/tuần phải là số nguyên từ 0 đến 80.";
        }
        if (values.githubUrl.trim() && !values.githubUrl.trim().startsWith("https://")) {
            next.githubUrl = "Liên kết GitHub phải bắt đầu bằng https://";
        }
        if (values.linkedinUrl.trim() && !values.linkedinUrl.trim().startsWith("https://")) {
            next.linkedinUrl = "Liên kết LinkedIn phải bắt đầu bằng https://";
        }
        if (values.bio.length > 3000) next.bio = "Giới thiệu tối đa 3000 ký tự.";
        if (values.goal.length > 2000) next.goal = "Mục tiêu tối đa 2000 ký tự.";
        setClientErrors(next);
        return Object.keys(next).length === 0;
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!validateClient()) return;

        const payload: Record<string, unknown> = {
            name: values.name.trim(),
            headline: values.headline.trim(),
            bio: values.bio.trim(),
            phone: values.phone.trim() || null,
            schoolId: values.schoolId || null,
            facultyId: values.facultyId || null,
            majorId: values.majorId || null,
            studentCode: values.studentCode.trim() || null,
            yearOfStudy: values.yearOfStudy ? Number(values.yearOfStudy) : null,
            gpa: values.gpa.trim() ? Number(values.gpa) : null,
            goal: values.goal.trim(),
            hoursPerWeek: values.hoursPerWeek.trim() ? Number(values.hoursPerWeek) : null,
            preferredLocation: values.preferredLocation.trim() || null,
            openToRemote: values.openToRemote,
            githubUrl: values.githubUrl.trim() || null,
            linkedinUrl: values.linkedinUrl.trim() || null,
        };

        try {
            await mutation.run(payload);
            try {
                window.localStorage.removeItem(draftKey);
            } catch {
                // Bỏ qua
            }
            setDraftRestored(false);
            toast.success("Đã lưu thay đổi hồ sơ.");
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
        }
    };

    return (
        <form onSubmit={handleSubmit} noValidate className="flex flex-col rounded-xl bg-primary px-6 py-2 shadow-xs ring-1 ring-secondary">
            {(isDirty || draftRestored) && (
                <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-secondary px-4 py-2.5 text-sm">
                    <span className="text-secondary">
                        {draftRestored ? "Đã khôi phục bản nháp chưa lưu từ trình duyệt." : "Thay đổi của bạn đang được tự lưu nháp trên trình duyệt."}
                    </span>
                    <Button type="button" color="link-gray" size="sm" iconLeading={RefreshCcw01} onClick={handleDiscardDraft}>
                        Khôi phục bản đã lưu
                    </Button>
                </div>
            )}

            <FormSection
                title="Thông tin cơ bản"
                description="Hiển thị trên hồ sơ của bạn. Email và số điện thoại được ẩn khi doanh nghiệp xem hồ sơ ứng tuyển."
                example="Sinh viên năm 4 CNTT — định hướng Backend TypeScript / Go"
            >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-1">
                        <Input
                            label="Họ và tên"
                            isRequired
                            value={values.name}
                            onChange={(v) => updateField("name", v)}
                            isInvalid={Boolean(errors.name)}
                            placeholder="Nguyễn Văn A"
                        />
                        <FieldError message={errors.name} />
                    </div>
                    <div className="flex flex-col gap-1">
                        <Input
                            label="Số điện thoại"
                            value={values.phone}
                            onChange={(v) => updateField("phone", v)}
                            isInvalid={Boolean(errors.phone)}
                            placeholder="0912345678"
                            hint="Chỉ dùng để nhà trường liên hệ khi cần."
                        />
                        <FieldError message={errors.phone} />
                    </div>
                </div>

                <div className="flex flex-col gap-1">
                    <Input
                        label="Tiêu đề ngắn"
                        value={values.headline}
                        onChange={(v) => updateField("headline", v)}
                        isInvalid={Boolean(errors.headline)}
                        placeholder="Ví dụ: Sinh viên năm 4 CNTT — Backend Node.js & PostgreSQL"
                    />
                    <FieldError message={errors.headline} />
                </div>

                <div className="flex flex-col gap-1">
                    <TextArea
                        label="Giới thiệu bản thân"
                        rows={4}
                        value={values.bio}
                        onChange={(v) => updateField("bio", v)}
                        isInvalid={Boolean(errors.bio)}
                        placeholder="Tóm tắt thế mạnh, hướng nghiên cứu hoặc kinh nghiệm thực hành nổi bật..."
                    />
                    <div className="flex items-center justify-between gap-2">
                        <FieldError message={errors.bio} />
                        <CharCounter value={values.bio} max={3000} className="ml-auto" />
                    </div>
                </div>
            </FormSection>

            <FormSection
                title="Thông tin học tập"
                description="Chọn khoa và ngành theo danh mục của trường. GPA là tùy chọn."
                example="MSSV B21DCCN001, Khoa CNTT, Năm 4"
            >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-1">
                        <Input
                            label="Mã số sinh viên (MSSV)"
                            value={values.studentCode}
                            onChange={(v) => updateField("studentCode", v)}
                            isInvalid={Boolean(errors.studentCode)}
                            placeholder="B21DCCN001"
                        />
                        <FieldError message={errors.studentCode} />
                    </div>
                    <div className="flex flex-col gap-1">
                        <NativeSelect
                            label="Trường"
                            value={values.schoolId}
                            onChange={(e) => {
                                const nextSchool = e.target.value;
                                updateField("schoolId", nextSchool);
                                if (values.facultyId && !catalog.faculties.some((f) => f.id === values.facultyId && (!nextSchool || f.schoolId === nextSchool))) {
                                    updateField("facultyId", "");
                                    updateField("majorId", "");
                                }
                            }}
                            options={[
                                { label: "-- Chọn trường --", value: "" },
                                ...catalog.schools.map((s) => ({ label: s.name, value: s.id })),
                            ]}
                        />
                        <FieldError message={errors.schoolId} />
                    </div>
                    <div className="flex flex-col gap-1">
                        <NativeSelect
                            label="Khoa"
                            value={values.facultyId}
                            onChange={(e) => {
                                const nextFaculty = e.target.value;
                                updateField("facultyId", nextFaculty);
                                if (values.majorId && !catalog.majors.some((m) => m.id === values.majorId && (!nextFaculty || m.facultyId === nextFaculty))) {
                                    updateField("majorId", "");
                                }
                            }}
                            options={[
                                { label: "-- Chọn khoa --", value: "" },
                                ...filteredFaculties.map((f) => ({ label: f.name, value: f.id })),
                            ]}
                        />
                        <FieldError message={errors.facultyId} />
                    </div>
                    <div className="flex flex-col gap-1">
                        <NativeSelect
                            label="Ngành học"
                            value={values.majorId}
                            onChange={(e) => updateField("majorId", e.target.value)}
                            options={[
                                { label: "-- Chọn ngành --", value: "" },
                                ...filteredMajors.map((m) => ({ label: m.name, value: m.id })),
                            ]}
                        />
                        <FieldError message={errors.majorId} />
                    </div>
                    <div className="flex flex-col gap-1">
                        <NativeSelect
                            label="Năm học"
                            value={values.yearOfStudy}
                            onChange={(e) => updateField("yearOfStudy", e.target.value)}
                            options={[
                                { label: "-- Chọn năm học --", value: "" },
                                ...[1, 2, 3, 4, 5, 6].map((y) => ({ label: `Năm ${y}`, value: String(y) })),
                            ]}
                        />
                        <FieldError message={errors.yearOfStudy} />
                    </div>
                    <div className="flex flex-col gap-1">
                        <Input
                            label="GPA (tùy chọn, thang 4)"
                            type="number"
                            value={values.gpa}
                            onChange={(v) => updateField("gpa", v)}
                            isInvalid={Boolean(errors.gpa)}
                            placeholder="3.45"
                            hint="Không bắt buộc; bỏ trống nếu bạn không muốn hiển thị."
                        />
                        <FieldError message={errors.gpa} />
                    </div>
                </div>
            </FormSection>

            <FormSection
                title="Mục tiêu và điều kiện làm việc"
                description="Giúp hệ thống AI gợi ý bài toán phù hợp với lịch học và địa điểm của bạn."
            >
                <div className="flex flex-col gap-1">
                    <TextArea
                        label="Mục tiêu nghề nghiệp"
                        rows={3}
                        value={values.goal}
                        onChange={(v) => updateField("goal", v)}
                        isInvalid={Boolean(errors.goal)}
                        placeholder="Ví dụ: Tìm cơ hội thực tập Backend 6 tháng để tham gia phát triển hệ thống chịu tải cao..."
                    />
                    <div className="flex items-center justify-between gap-2">
                        <FieldError message={errors.goal} />
                        <CharCounter value={values.goal} max={2000} className="ml-auto" />
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-1">
                        <Input
                            label="Số giờ có thể dành mỗi tuần"
                            type="number"
                            value={values.hoursPerWeek}
                            onChange={(v) => updateField("hoursPerWeek", v)}
                            isInvalid={Boolean(errors.hoursPerWeek)}
                            placeholder="20"
                        />
                        <FieldError message={errors.hoursPerWeek} />
                    </div>
                    <div className="flex flex-col gap-1">
                        <Input
                            label="Địa điểm mong muốn"
                            value={values.preferredLocation}
                            onChange={(v) => updateField("preferredLocation", v)}
                            isInvalid={Boolean(errors.preferredLocation)}
                            placeholder="Hà Nội"
                        />
                        <FieldError message={errors.preferredLocation} />
                    </div>
                </div>

                <Toggle
                    size="md"
                    isSelected={values.openToRemote}
                    onChange={(selected) => updateField("openToRemote", selected)}
                    label="Sẵn sàng làm việc từ xa (Remote / Hybrid)"
                    hint="Tăng số lượng bài toán phù hợp nếu bạn có thể cộng tác trực tuyến."
                />
            </FormSection>

            <FormSection
                title="Liên kết cá nhân"
                description="Chỉ nhận liên kết bắt đầu bằng https://."
                example="https://github.com/ten-cua-ban"
            >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-1">
                        <Input
                            label="GitHub"
                            type="url"
                            value={values.githubUrl}
                            onChange={(v) => updateField("githubUrl", v)}
                            isInvalid={Boolean(errors.githubUrl)}
                            placeholder="https://github.com/username"
                        />
                        <FieldError message={errors.githubUrl} />
                    </div>
                    <div className="flex flex-col gap-1">
                        <Input
                            label="LinkedIn (tùy chọn)"
                            type="url"
                            value={values.linkedinUrl}
                            onChange={(v) => updateField("linkedinUrl", v)}
                            isInvalid={Boolean(errors.linkedinUrl)}
                            placeholder="https://linkedin.com/in/username"
                        />
                        <FieldError message={errors.linkedinUrl} />
                    </div>
                </div>
            </FormSection>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-secondary py-5">
                <p className="flex items-center gap-1.5 text-sm text-tertiary">
                    {!isDirty && (
                        <>
                            <CheckCircle className="size-4 text-fg-success-secondary" aria-hidden="true" />
                            <span>Mọi thay đổi đã được lưu.</span>
                        </>
                    )}
                </p>
                <div className="flex items-center gap-3">
                    {isDirty && (
                        <Button type="button" color="secondary" size="md" onClick={handleDiscardDraft} isDisabled={mutation.isLoading}>
                            Hủy thay đổi
                        </Button>
                    )}
                    <Button type="submit" color="primary" size="md" iconLeading={Save01} isLoading={mutation.isLoading} isDisabled={!isDirty}>
                        Lưu hồ sơ
                    </Button>
                </div>
            </div>
        </form>
    );
}
