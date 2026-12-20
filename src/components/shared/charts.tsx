"use client";

import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatNumber } from "@/lib/datetime";
import { cx } from "@/utils/cx";

// Màu lấy từ token CSS nên tự đổi theo chế độ sáng/tối.
const PALETTE = ["var(--color-brand-600)", "var(--color-neutral-500)", "var(--color-brand-300)", "var(--color-neutral-300)"] as const;
const AXIS = { fontSize: 12, fill: "var(--color-text-tertiary)" } as const;
const GRID = "var(--color-border-secondary)";

export type ChartDatum = Record<string, string | number>;
export interface ChartSeries { key: string; label: string }

interface ShellProps {
    title: string;
    description?: string;
    data: ChartDatum[];
    /** Cột nhãn của bảng số liệu thay thế. */
    categoryKey: string;
    categoryLabel: string;
    series: ChartSeries[];
    height?: number;
    className?: string;
    children: ReactNode;
}

function ChartShell({ title, description, data, categoryKey, categoryLabel, series, height = 288, className, children }: ShellProps) {
    return (
        <figure className={cx("flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary", className)}>
            <figcaption className="flex flex-col gap-0.5">
                <span className="text-md font-semibold text-primary">{title}</span>
                {description && <span className="text-sm text-tertiary">{description}</span>}
            </figcaption>
            {data.length === 0 ? (
                <p className="py-10 text-center text-sm text-tertiary">Chưa có dữ liệu để vẽ biểu đồ.</p>
            ) : (
                <div style={{ height }} aria-hidden="true" className="w-full">
                    <ResponsiveContainer width="100%" height="100%">
                        {children as React.ReactElement}
                    </ResponsiveContainer>
                </div>
            )}
            {/* Bảng số liệu thay thế cho trình đọc màn hình */}
            <table className="sr-only">
                <caption>{`Số liệu của biểu đồ ${title}`}</caption>
                <thead>
                    <tr>
                        <th scope="col">{categoryLabel}</th>
                        {series.map((s) => (
                            <th key={s.key} scope="col">{s.label}</th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {data.map((row, i) => (
                        <tr key={i}>
                            <th scope="row">{String(row[categoryKey])}</th>
                            {series.map((s) => (
                                <td key={s.key}>{typeof row[s.key] === "number" ? formatNumber(row[s.key] as number, 1) : String(row[s.key] ?? "")}</td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </figure>
    );
}

const tooltipStyle = { borderRadius: 8, border: "1px solid var(--color-border-secondary)", background: "var(--color-bg-primary)", fontSize: 13 } as const;
const fmt = (v: unknown) => (typeof v === "number" ? formatNumber(v, Number.isInteger(v) ? 0 : 1) : String(v));

export interface CartesianChartProps {
    title: string;
    description?: string;
    data: ChartDatum[];
    xKey: string;
    xLabel?: string;
    series: ChartSeries[];
    height?: number;
    className?: string;
    /** "vertical" vẽ thanh nằm ngang: dùng khi nhãn nhóm dài (tên khoa, ngành) để không bị cắt hoặc chồng nhau. */
    layout?: "horizontal" | "vertical";
}

const ROW_HEIGHT = 40;

export function BarChartCard({ title, description, data, xKey, xLabel = "Nhóm", series, height, className, layout = "horizontal" }: CartesianChartProps) {
    if (layout === "vertical") {
        return (
            <ChartShell {...{ title, description, data, className, series }} height={height ?? Math.max(200, data.length * ROW_HEIGHT * series.length + 24)} categoryKey={xKey} categoryLabel={xLabel}>
                <BarChart data={data} layout="vertical" margin={{ top: 4, right: 40, bottom: 0, left: 8 }}>
                    <CartesianGrid horizontal={false} stroke={GRID} />
                    <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={fmt} />
                    <YAxis type="category" dataKey={xKey} width={170} interval={0} tick={AXIS} tickLine={false} axisLine={false} />
                    <Tooltip formatter={fmt} contentStyle={tooltipStyle} cursor={{ fill: "var(--color-bg-secondary)" }} />
                    {series.length > 1 && <Legend iconType="circle" wrapperStyle={{ fontSize: 13 }} />}
                    {series.map((s, i) => (
                        <Bar key={s.key} dataKey={s.key} name={s.label} fill={PALETTE[i % PALETTE.length]} radius={[0, 4, 4, 0]} label={{ position: "right", fontSize: 12, fill: "var(--color-text-secondary)", formatter: fmt }} />
                    ))}
                </BarChart>
            </ChartShell>
        );
    }
    return (
        <ChartShell {...{ title, description, data, height, className, series }} categoryKey={xKey} categoryLabel={xLabel}>
            <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey={xKey} tick={AXIS} tickLine={false} axisLine={false} />
                <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={fmt} />
                <Tooltip formatter={fmt} contentStyle={tooltipStyle} cursor={{ fill: "var(--color-bg-secondary)" }} />
                {series.length > 1 && <Legend iconType="circle" wrapperStyle={{ fontSize: 13 }} />}
                {series.map((s, i) => (
                    <Bar key={s.key} dataKey={s.key} name={s.label} fill={PALETTE[i % PALETTE.length]} radius={[4, 4, 0, 0]} />
                ))}
            </BarChart>
        </ChartShell>
    );
}

export function LineChartCard({ title, description, data, xKey, xLabel = "Thời gian", series, height, className }: CartesianChartProps) {
    return (
        <ChartShell {...{ title, description, data, height, className, series }} categoryKey={xKey} categoryLabel={xLabel}>
            <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey={xKey} tick={AXIS} tickLine={false} axisLine={false} />
                <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={fmt} />
                <Tooltip formatter={fmt} contentStyle={tooltipStyle} />
                {series.length > 1 && <Legend iconType="circle" wrapperStyle={{ fontSize: 13 }} />}
                {series.map((s, i) => (
                    <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={PALETTE[i % PALETTE.length]} strokeWidth={2} dot={false} />
                ))}
            </LineChart>
        </ChartShell>
    );
}

export interface HistogramCardProps {
    title: string;
    description?: string;
    /** Mỗi phần tử là một khoảng điểm, ví dụ { bucket: "70-79", count: 12 }. */
    data: { bucket: string; count: number }[];
    countLabel?: string;
    height?: number;
    className?: string;
}

export function HistogramCard({ title, description, data, countLabel = "Số lượng", height, className }: HistogramCardProps) {
    return (
        <ChartShell {...{ title, description, height, className }} data={data} categoryKey="bucket" categoryLabel="Khoảng điểm" series={[{ key: "count", label: countLabel }]}>
            <BarChart data={data} barCategoryGap={2} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="bucket" tick={AXIS} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />
                <Tooltip formatter={fmt} contentStyle={tooltipStyle} cursor={{ fill: "var(--color-bg-secondary)" }} />
                <Bar dataKey="count" name={countLabel} fill={PALETTE[0]} radius={[2, 2, 0, 0]} />
            </BarChart>
        </ChartShell>
    );
}

export interface FunnelCardProps {
    title: string;
    description?: string;
    /** Các bước theo thứ tự từ đầu phễu, ví dụ [{ name: "Ứng tuyển", value: 120 }, ...]. */
    steps: { name: string; value: number }[];
    height?: number;
    className?: string;
}

export function FunnelCard({ title, description, steps, height, className }: FunnelCardProps) {
    const top = steps[0]?.value ?? 0;
    // Gắn tỷ lệ so với bước đầu để hiển thị bằng chữ, không chỉ bằng độ dài thanh.
    const data = steps.map((s) => ({ name: s.name, value: s.value, rate: top > 0 ? Math.round((s.value / top) * 100) : 0 }));
    return (
        <ChartShell {...{ title, description, data, className }} height={height ?? Math.max(160, steps.length * 52)} categoryKey="name" categoryLabel="Bước" series={[{ key: "value", label: "Số lượng" }, { key: "rate", label: "Tỷ lệ so với bước đầu (%)" }]}>
            <BarChart data={data} layout="vertical" margin={{ top: 0, right: 48, bottom: 0, left: 8 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="name" width={110} tick={AXIS} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v, _n, item) => [`${fmt(v)} (${(item.payload as { rate: number }).rate}%)`, "Số lượng"]} contentStyle={tooltipStyle} cursor={{ fill: "var(--color-bg-secondary)" }} />
                <Bar dataKey="value" fill={PALETTE[0]} radius={[0, 4, 4, 0]} label={{ position: "right", fontSize: 12, fill: "var(--color-text-secondary)", formatter: fmt }} />
            </BarChart>
        </ChartShell>
    );
}

export interface RadarCardProps {
    title: string;
    description?: string;
    data: { subject: string; value: number; compare?: number }[];
    valueLabel?: string;
    compareLabel?: string;
    max?: number;
    height?: number;
    className?: string;
}

export function RadarCard({ title, description, data, valueLabel = "Điểm", compareLabel = "Trung bình", max = 10, height, className }: RadarCardProps) {
    const hasCompare = data.some((d) => d.compare !== undefined);
    const series: ChartSeries[] = [{ key: "value", label: valueLabel }, ...(hasCompare ? [{ key: "compare", label: compareLabel }] : [])];
    return (
        <ChartShell {...{ title, description, className, height, data, series }} categoryKey="subject" categoryLabel="Tiêu chí">
            <RadarChart data={data} outerRadius="75%">
                <PolarGrid stroke={GRID} />
                <PolarAngleAxis dataKey="subject" tick={AXIS} />
                <PolarRadiusAxis domain={[0, max]} tick={AXIS} />
                <Tooltip formatter={fmt} contentStyle={tooltipStyle} />
                {hasCompare && <Radar name={compareLabel} dataKey="compare" stroke={PALETTE[1]} fill={PALETTE[1]} fillOpacity={0.15} />}
                <Radar name={valueLabel} dataKey="value" stroke={PALETTE[0]} fill={PALETTE[0]} fillOpacity={0.25} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 13 }} />
            </RadarChart>
        </ChartShell>
    );
}
