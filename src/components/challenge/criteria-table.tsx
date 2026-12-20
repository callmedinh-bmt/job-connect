import { Badge } from "@/components/base/badges/badges";
import type { ChallengeCriterionItem } from "./types";

export interface CriteriaTableProps {
    criteria: ChallengeCriterionItem[];
    locked?: boolean;
}

export function CriteriaTable({ criteria, locked = false }: CriteriaTableProps) {
    if (criteria.length === 0) {
        return <p className="text-sm text-tertiary">Chưa có tiêu chí chấm điểm được công bố.</p>;
    }

    const totalWeight = criteria.reduce((sum, c) => sum + c.weight, 0);

    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-tertiary">
                    Thang điểm mỗi tiêu chí từ 0 đến 10 (bước 0,5). Tổng điểm quy đổi theo trọng số.
                </p>
                {locked && (
                    <Badge size="sm" type="color" color="gray">
                        Đã khóa sau duyệt
                    </Badge>
                )}
            </div>

            <div className="overflow-x-auto rounded-xl border border-secondary">
                <table className="w-full border-collapse text-left text-sm">
                    <thead>
                        <tr className="border-b border-secondary bg-secondary_subtle text-xs font-semibold text-tertiary">
                            <th scope="col" className="px-4 py-3">
                                Tiêu chí
                            </th>
                            <th scope="col" className="px-4 py-3">
                                Nhóm
                            </th>
                            <th scope="col" className="px-4 py-3">
                                Mô tả đánh giá
                            </th>
                            <th scope="col" className="px-4 py-3 text-right">
                                Trọng số
                            </th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-secondary bg-primary">
                        {criteria.map((c) => (
                            <tr key={c.id} className="align-top">
                                <td className="px-4 py-3 font-medium text-primary">{c.name}</td>
                                <td className="px-4 py-3 whitespace-nowrap">
                                    <Badge size="sm" type="color" color="gray">
                                        {c.category}
                                    </Badge>
                                </td>
                                <td className="px-4 py-3 text-secondary">{c.description || "—"}</td>
                                <td className="tabular px-4 py-3 text-right font-semibold text-primary whitespace-nowrap">
                                    {c.weight}%
                                </td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot>
                        <tr className="border-t border-secondary bg-secondary_subtle font-semibold text-primary">
                            <td colSpan={3} className="px-4 py-2.5 text-right text-xs uppercase tracking-wide text-tertiary">
                                Tổng trọng số
                            </td>
                            <td className="tabular px-4 py-2.5 text-right text-sm text-brand-secondary">{totalWeight}%</td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        </div>
    );
}
