"use client";

import { useCallback, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  CheckmarkCircle02Icon,
  Copy01Icon,
  Share08Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { trackButtonClick } from "@/lib/analytics";

interface ProductQrCardProps {
  productTitle: string;
  canonicalUrl: string;
}

const QUIET_ZONE_MODULES = 3;

function isFinderModule(row: number, col: number, size: number): boolean {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= size - 7;
  const inBottomLeft = row >= size - 7 && col < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

function isInsideCenterLogoZone(
  row: number,
  col: number,
  size: number,
  logoSpan: number
): boolean {
  const start = Math.floor((size - logoSpan) / 2);
  const end = start + logoSpan;
  return row >= start && row < end && col >= start && col < end;
}

export default function ProductQrCard({
  productTitle,
  canonicalUrl,
}: ProductQrCardProps) {
  const [copied, setCopied] = useState(false);

  const qrLayout = useMemo(() => {
    const qr = QRCode.create(canonicalUrl, { errorCorrectionLevel: "M" });
    const size = qr.modules.size;

    // Compact odd center clear zone (~1-3% of matrix area, safely within M 15% ECC)
    let logoSpan = size <= 25 ? 3 : 5;
    if (logoSpan % 2 === 0) logoSpan -= 1;

    const totalSize = size + QUIET_ZONE_MODULES * 2;

    // Render individual plump rounded dots instead of merged bars for bigger dot visuals
    const dots: Array<{ row: number; col: number }> = [];
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const isDark = Boolean(qr.modules.get(r, c));
        if (
          isDark &&
          !isFinderModule(r, c, size) &&
          !isInsideCenterLogoZone(r, c, size, logoSpan)
        ) {
          dots.push({ row: r, col: c });
        }
      }
    }

    const finders = [
      { row: 0, col: 0 },
      { row: 0, col: size - 7 },
      { row: size - 7, col: 0 },
    ];

    return { size, totalSize, logoSpan, dots, finders };
  }, [canonicalUrl]);

  const handleCopyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      trackButtonClick({
        label: "qr_copy_link",
        location: "product_qr_card",
        destination: canonicalUrl,
      });
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }, [canonicalUrl]);

  const handleShare = useCallback(async () => {
    trackButtonClick({
      label: "qr_share_product",
      location: "product_qr_card",
      destination: canonicalUrl,
    });
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: productTitle,
          text: `Check out ${productTitle} on Metricmart`,
          url: canonicalUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyLink();
  }, [canonicalUrl, handleCopyLink, productTitle]);

  return (
    <section
      aria-label="Share product QR code"
      className="w-full p-4 rounded-2xl border border-gray-200 bg-white flex flex-col gap-3.5"
    >
      <div className="flex flex-col gap-0.5 min-w-0">
        <h2 className="text-sm font-general font-bold tracking-tight text-neutral-900">
          Scan &amp; Share Product
        </h2>
        <p className="text-xs font-general font-medium text-gray-500 truncate">
          {canonicalUrl}
        </p>
      </div>

      {/* High-contrast quiet-zone card; non-downloadable display */}
      <div className="flex justify-center">
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="p-2.5 bg-white rounded-2xl border border-gray-200 shadow-xs w-56 h-56 sm:w-48 sm:h-48 select-none"
        >
          <svg
            viewBox={`0 0 ${qrLayout.totalSize} ${qrLayout.totalSize}`}
            role="img"
            aria-label={`QR code for ${productTitle}`}
            className="w-full h-full pointer-events-none select-none"
          >
            <rect
              width={qrLayout.totalSize}
              height={qrLayout.totalSize}
              fill="#FFFFFF"
              rx={1}
            />

            {/* Individual large rounded QR dots */}
            {qrLayout.dots.map((dot) => (
              <circle
                key={`${dot.row}-${dot.col}`}
                cx={dot.col + QUIET_ZONE_MODULES + 0.5}
                cy={dot.row + QUIET_ZONE_MODULES + 0.5}
                r={0.44}
                fill="#111827"
              />
            ))}

            {/* Clean merged rounded finder corners */}
            {qrLayout.finders.map((f) => {
              const x = f.col + QUIET_ZONE_MODULES;
              const y = f.row + QUIET_ZONE_MODULES;
              return (
                <g key={`finder-${f.row}-${f.col}`}>
                  <rect
                    x={x + 0.5}
                    y={y + 0.5}
                    width={6}
                    height={6}
                    rx={1.5}
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth={1}
                  />
                  <rect
                    x={x + 2}
                    y={y + 2}
                    width={3}
                    height={3}
                    rx={0.9}
                    fill="#111827"
                  />
                </g>
              );
            })}

            {/* Center brand M without background box using Clash Display / bundled Clash font */}
            <text
              x={qrLayout.totalSize / 2}
              y={qrLayout.totalSize / 2 + 0.1}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#111827"
              fontSize={qrLayout.logoSpan * 0.85}
              fontWeight="900"
              className="font-cabinet font-bold"
              fontFamily="var(--font-cabinet), 'Clash Display', sans-serif"
            >
              m
            </text>
          </svg>
        </div>
      </div>

      {/* Responsive flex action bar (Copy & Share only; no QR download) */}
      <div className="flex flex-wrap items-center justify-between gap-2 w-full">
        <button
          type="button"
          onClick={handleCopyLink}
          className="flex-1 min-w-[110px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-general font-semibold bg-neutral-900 text-white hover:bg-neutral-800 transition-colors cursor-pointer whitespace-nowrap"
        >
          <HugeiconsIcon
            icon={copied ? CheckmarkCircle02Icon : Copy01Icon}
            size={14}
          />
          <span>{copied ? "Copied link" : "Copy link"}</span>
        </button>

        <button
          type="button"
          onClick={handleShare}
          className="flex-1 min-w-[96px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-general font-semibold bg-gray-100 hover:bg-gray-200 text-gray-800 border border-gray-200 transition-colors cursor-pointer whitespace-nowrap"
          aria-label="Share product"
        >
          <HugeiconsIcon icon={Share08Icon} size={14} />
          <span>Share</span>
        </button>
      </div>
    </section>
  );
}
