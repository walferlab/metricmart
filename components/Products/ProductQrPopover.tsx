"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Copy01Icon,
  Download02Icon,
  QrCodeIcon,
  Share08Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { trackButtonClick } from "@/lib/analytics";

interface ProductQrPopoverProps {
  title: string;
  canonicalUrl: string;
  triggerLabel?: string;
  triggerClassName?: string;
  modalHeading?: string;
}

const QUIET_ZONE = 4;
const BRAND_SKY = "#0EA5E9";
const BRAND_SKY_DARK = "#0284C7";
const BRAND_SKY_SURFACE = "#F0F9FF";

function isFinderModule(row: number, col: number, size: number): boolean {
  return (
    (row < 7 && col < 7) ||
    (row < 7 && col >= size - 7) ||
    (row >= size - 7 && col < 7)
  );
}

function isInsideCenterCutout(
  row: number,
  col: number,
  size: number,
  cutoutSpan: number
): boolean {
  const start = Math.floor((size - cutoutSpan) / 2);
  const end = start + cutoutSpan;
  return row >= start && row < end && col >= start && col < end;
}

export default function ProductQrPopover({
  title,
  canonicalUrl,
  triggerLabel = "Share & QR",
  triggerClassName,
  modalHeading = "Share",
}: ProductQrPopoverProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const qrData = useMemo(() => {
    const qr = QRCode.create(canonicalUrl, { errorCorrectionLevel: "H" });
    const size = qr.modules.size;
    const cutoutSpan = size <= 25 ? 5 : size <= 33 ? 7 : 9;
    const totalSize = size + QUIET_ZONE * 2;

    const modules: Array<{ row: number; col: number }> = [];
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (
          Boolean(qr.modules.get(r, c)) &&
          !isFinderModule(r, c, size) &&
          !isInsideCenterCutout(r, c, size, cutoutSpan)
        ) {
          modules.push({ row: r, col: c });
        }
      }
    }

    const finders = [
      { row: 0, col: 0 },
      { row: 0, col: size - 7 },
      { row: size - 7, col: 0 },
    ];

    return { size, totalSize, cutoutSpan, modules, finders };
  }, [canonicalUrl]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const shortDisplayUrl = useMemo(
    () => canonicalUrl.replace(/^https?:\/\/(www\.)?/, ""),
    [canonicalUrl]
  );

  const handleCopyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      trackButtonClick({
        label: "qr_copy_link",
        location: "share_qr_modal",
        destination: canonicalUrl,
      });
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }, [canonicalUrl]);

  const handleDownloadQr = useCallback(async () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    trackButtonClick({
      label: "qr_download_png",
      location: "share_qr_modal",
      destination: canonicalUrl,
    });

    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(svgEl);
    const svgBlob = new Blob([svgString], {
      type: "image/svg+xml;charset=utf-8",
    });
    const svgUrl = URL.createObjectURL(svgBlob);

    const loadImage = (src: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new window.Image();
        image.crossOrigin = "anonymous";
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = src;
      });

    try {
      const [qrImg, logoImg] = await Promise.all([
        loadImage(svgUrl),
        loadImage("/logo.png"),
      ]);

      const px = 1024;
      const canvas = document.createElement("canvas");
      canvas.width = px;
      canvas.height = px;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = BRAND_SKY_SURFACE;
        ctx.beginPath();
        ctx.roundRect(0, 0, px, px, 72);
        ctx.fill();

        const pad = 44;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(pad, pad, px - pad * 2, px - pad * 2, 52);
        ctx.clip();
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(pad, pad, px - pad * 2, px - pad * 2);
        ctx.drawImage(qrImg, pad, pad, px - pad * 2, px - pad * 2);
        ctx.restore();

        const innerPx = px - pad * 2;
        const cutoutPx = (qrData.cutoutSpan / qrData.totalSize) * innerPx;
        const center = px / 2;
        ctx.save();
        ctx.beginPath();
        ctx.arc(center, center, cutoutPx * 0.56, 0, Math.PI * 2);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
        ctx.restore();

        const logoPx = cutoutPx * 0.86;
        ctx.save();
        ctx.beginPath();
        ctx.arc(center, center, logoPx / 2, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(
          logoImg,
          center - logoPx / 2,
          center - logoPx / 2,
          logoPx,
          logoPx
        );
        ctx.restore();

        const pngUrl = canvas.toDataURL("image/png");
        const safeName = title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 48);
        const a = document.createElement("a");
        a.href = pngUrl;
        a.download = `${safeName || "metricmart"}-qr.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    } catch {
      // Ignore export error
    } finally {
      URL.revokeObjectURL(svgUrl);
    }
  }, [canonicalUrl, qrData.cutoutSpan, qrData.totalSize, title]);

  const handleShare = useCallback(async () => {
    trackButtonClick({
      label: "qr_share_native",
      location: "share_qr_modal",
      destination: canonicalUrl,
    });
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function"
    ) {
      try {
        await navigator.share({
          title,
          text: `Check out ${title} on Metricmart`,
          url: canonicalUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyLink();
  }, [canonicalUrl, handleCopyLink, title]);

  const cutoutPct = (qrData.cutoutSpan / qrData.totalSize) * 100;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          triggerClassName ??
          "inline-flex items-center justify-center gap-2 h-9 px-4 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] text-ink-primary text-xs font-semibold transition-colors cursor-pointer"
        }
      >
        <HugeiconsIcon icon={QrCodeIcon} size={15} strokeWidth={1.6} />
        <span>{triggerLabel}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-80 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${modalHeading} QR code`}
            className="w-full max-w-sm rounded-3xl bg-white p-6 sm:p-8 flex flex-col gap-5 border border-black/[0.08]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-bold tracking-[-0.02em] text-ink-primary">
                  {modalHeading}
                </h2>
                <p className="text-xs font-medium text-ink-secondary truncate mt-0.5">
                  {title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close share dialog"
                className="w-8 h-8 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] inline-flex items-center justify-center text-ink-primary cursor-pointer shrink-0 transition-colors"
              >
                <HugeiconsIcon icon={Cancel01Icon} size={16} strokeWidth={1.6} />
              </button>
            </div>

            <div className="flex justify-center py-1">
              <div className="rounded-3xl bg-[#F0F9FF] border border-[#BAE6FD]/80 p-3">
                <div className="relative w-52 h-52 sm:w-56 sm:h-56 rounded-xl overflow-hidden bg-white select-none">
                  <svg
                    ref={svgRef}
                    viewBox={`0 0 ${qrData.totalSize} ${qrData.totalSize}`}
                    role="img"
                    aria-label={`QR code for ${title}`}
                    className="w-full h-full bg-white"
                  >
                    <rect
                      width={qrData.totalSize}
                      height={qrData.totalSize}
                      fill="#FFFFFF"
                    />

                    {qrData.modules.map((m) => (
                      <rect
                        key={`${m.row}-${m.col}`}
                        x={m.col + QUIET_ZONE + 0.08}
                        y={m.row + QUIET_ZONE + 0.08}
                        width={0.84}
                        height={0.84}
                        rx={0.42}
                        fill={BRAND_SKY_DARK}
                      />
                    ))}

                    {qrData.finders.map((f) => {
                      const x = f.col + QUIET_ZONE;
                      const y = f.row + QUIET_ZONE;
                      return (
                        <g key={`finder-${f.row}-${f.col}`}>
                          <rect
                            x={x + 0.5}
                            y={y + 0.5}
                            width={6}
                            height={6}
                            rx={2}
                            fill="none"
                            stroke={BRAND_SKY}
                            strokeWidth={1}
                          />
                          <rect
                            x={x + 2}
                            y={y + 2}
                            width={3}
                            height={3}
                            rx={1.1}
                            fill={BRAND_SKY}
                          />
                        </g>
                      );
                    })}
                  </svg>

                  <div
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-white rounded-full p-1.5 flex items-center justify-center"
                    style={{
                      width: `${cutoutPct * 1.12}%`,
                      height: `${cutoutPct * 1.12}%`,
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/logo.png"
                      alt="Metricmart"
                      className="w-full h-full object-contain rounded-full"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 pl-4 pr-1.5 h-10 rounded-full bg-surface-secondary border border-black/[0.06] min-w-0">
              <span className="text-xs font-medium text-ink-secondary truncate flex-1 select-all">
                {shortDisplayUrl}
              </span>
              <button
                type="button"
                onClick={handleCopyLink}
                aria-label="Copy link"
                className="w-7 h-7 rounded-full bg-white hover:bg-[#EFEFF2] text-ink-primary inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                <HugeiconsIcon
                  icon={copied ? CheckmarkCircle02Icon : Copy01Icon}
                  size={14}
                  strokeWidth={1.6}
                  className={copied ? "text-apple-green" : "text-ink-primary"}
                />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className="h-10 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] text-ink-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <HugeiconsIcon
                  icon={copied ? CheckmarkCircle02Icon : Copy01Icon}
                  size={14}
                  strokeWidth={1.6}
                  className={copied ? "text-apple-green" : ""}
                />
                <span>{copied ? "Copied" : "Copy Link"}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadQr()}
                className="h-10 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] text-ink-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <HugeiconsIcon icon={Download02Icon} size={14} strokeWidth={1.6} />
                <span>Download QR</span>
              </button>

              <button
                type="button"
                onClick={() => void handleShare()}
                className="h-10 rounded-full bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <HugeiconsIcon icon={Share08Icon} size={14} strokeWidth={1.6} />
                <span>Share</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
