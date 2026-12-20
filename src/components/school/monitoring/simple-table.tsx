"use client";

import type { ReactNode } from "react";
import { Table, TableCard } from "@/components/application/table/table";

export interface SimpleColumn<T> {
    id: string;
    label: string;
    cell: (row: T) => ReactNode;
    /** Căn phải cho cột số hoặc thao tác. */
    alignRight?: boolean;
}

export interface SimpleTableProps<T extends { id: string }> {
    caption: string;
    columns: SimpleColumn<T>[];
    rows: T[];
    empty: ReactNode;
    /** Dòng tóm tắt phía trên bảng, ví dụ số dòng đang hiển thị. */
    summary?: ReactNode;
}

/** Bảng dữ liệu: bảng trên màn hình rộng, danh sách thẻ trên điện thoại. Cột đầu là tiêu đề của dòng. */
export function SimpleTable<T extends { id: string }>({ caption, columns, rows, empty, summary }: SimpleTableProps<T>) {
    if (rows.length === 0) return <div className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary">{empty}</div>;

    const [head, ...rest] = columns;
    return (
        <TableCard.Root size="sm">
            {summary && <div className="border-b border-secondary px-4 py-3 text-sm text-tertiary">{summary}</div>}
            <div className="hidden md:block">
                <Table aria-label={caption}>
                    <Table.Header columns={columns}>
                        {(col) => <Table.Head id={col.id} label={col.label} isRowHeader={col.id === head?.id} />}
                    </Table.Header>
                    <Table.Body items={rows}>
                        {(row) => (
                            <Table.Row id={row.id} columns={columns}>
                                {(col) => <Table.Cell className={col.alignRight ? "text-right" : undefined}>{col.cell(row)}</Table.Cell>}
                            </Table.Row>
                        )}
                    </Table.Body>
                </Table>
            </div>
            <ul aria-label={caption} className="flex flex-col divide-y divide-secondary md:hidden">
                {rows.map((row) => (
                    <li key={row.id} className="flex flex-col gap-3 p-4">
                        <div className="min-w-0 text-md font-semibold text-primary">{head?.cell(row)}</div>
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
                            {rest.map((c) => (
                                <div key={c.id} className="flex min-w-0 flex-col gap-0.5">
                                    <dt className="text-xs text-quaternary">{c.label}</dt>
                                    <dd className="text-sm text-secondary">{c.cell(row)}</dd>
                                </div>
                            ))}
                        </dl>
                    </li>
                ))}
            </ul>
        </TableCard.Root>
    );
}
