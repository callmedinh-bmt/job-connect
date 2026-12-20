import { brand } from "@/config/brand";
import { cx } from "@/utils/cx";

// Vùng biểu tượng trong ảnh logo vuông 1024x1024 (bỏ phần chữ và viền trắng), tính bằng px của ảnh gốc.
const MARK = { x: 205, y: 160, w: 615, h: 535, source: 1024 } as const;

interface BrandLogoProps {
    /** Chiều cao biểu tượng (px). */
    height?: number;
    /** Hiện tên chữ bên cạnh biểu tượng. */
    showName?: boolean;
    /** Hiện logo PTIT cạnh logo sản phẩm. */
    showPtit?: boolean;
    className?: string;
    nameClassName?: string;
}

/** Logo sản phẩm (cắt riêng biểu tượng bằng CSS) kèm tên chữ và, tùy chọn, logo PTIT. */
export function BrandLogo({ height = 32, showName = true, showPtit = false, className, nameClassName }: BrandLogoProps) {
    const width = Math.round((height * MARK.w) / MARK.h);
    const scale = width / MARK.w;
    return (
        <span className={cx("inline-flex items-center gap-2.5", className)}>
            <span className="relative block shrink-0 overflow-hidden" style={{ width, height }} aria-hidden={showName ? true : undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                    src={brand.productLogoPath}
                    alt={showName ? "" : brand.name}
                    width={MARK.source * scale}
                    height={MARK.source * scale}
                    className="absolute max-w-none"
                    style={{ left: -MARK.x * scale, top: -MARK.y * scale, width: MARK.source * scale, height: MARK.source * scale }}
                />
            </span>
            {showName ? <span className={cx("text-base font-semibold tracking-tight text-primary", nameClassName)}>{brand.short}</span> : null}
            {showPtit ? (
                <>
                    <span className="h-6 w-px bg-border-secondary" aria-hidden="true" />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={brand.logoPath} alt="Học viện Công nghệ Bưu chính Viễn thông (PTIT)" className="h-8 w-auto" />
                </>
            ) : null}
        </span>
    );
}
