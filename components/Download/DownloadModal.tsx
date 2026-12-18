"use client";

import {
  Cancel01Icon,
  CheckmarkCircle02Icon,
  CloudSavingDone01Icon,
  Copy01Icon,
  Download01Icon,
  FileFavouriteIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState, useEffect, useCallback, useRef } from "react";
import { safeParseJsonResponse } from "@/lib/payments/http";
import { trackButtonClick } from "@/lib/analytics";

interface DownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  saleId: string;
  orderId?: string | null;
  productTitle: string;
}

interface FileInfo {
  fileName: string;
  fileSize: string;
  fileType: string;
  contentType: string;
  orderId?: string | null;
}

export default function DownloadModal(props: DownloadModalProps) {
  if (!props.isOpen || !props.saleId) return null;
  return <DownloadModalInner key={props.saleId} {...props} />;
}

function DownloadModalInner({
  onClose,
  saleId,
  orderId,
  productTitle,
}: DownloadModalProps) {
  const [fileInfo, setFileInfo] = useState<FileInfo | null>(null);
  const [infoLoading, setInfoLoading] = useState(true);
  const [infoError, setInfoError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [copiedOrderId, setCopiedOrderId] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch(`/api/checkout/download?saleId=${saleId}&info=1`, {
      signal: controller.signal,
    })
      .then((res) => safeParseJsonResponse<FileInfo & { error?: string }>(res))
      .then((parsed) => {
        if (!parsed.ok || parsed.isNonJson || !parsed.data) {
          setInfoError(parsed.data?.error ?? "Could not load file details.");
        } else if (parsed.data.error) {
          setInfoError(parsed.data.error);
        } else {
          setFileInfo(parsed.data);
        }
      })
      .catch((err) => {
        if (err.name !== "AbortError") setInfoError("Could not load file details.");
      })
      .finally(() => setInfoLoading(false));

    return () => controller.abort();
  }, [saleId]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !downloading) onClose();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [downloading, onClose]);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  const handleDownload = useCallback(async () => {
    setDownloading(true);
    setDownloadError("");
    trackButtonClick({
      label: "download_product_zip",
      location: "download_modal",
      itemId: saleId,
    });

    try {
      const res = await fetch(`/api/checkout/download?saleId=${saleId}`);
      const parsed = await safeParseJsonResponse<{
        downloadUrl?: string;
        fileName?: string;
        error?: string;
      }>(res);
      const data = parsed.data;

      if (!res.ok || parsed.isNonJson || !data?.downloadUrl) {
        setDownloadError(
          data?.error ?? "Unable to download right now. Please try again."
        );
        return;
      }

      const a = document.createElement("a");
      a.href = data.downloadUrl;
      a.download = data.fileName ?? fileInfo?.fileName ?? "download.pdf";
      a.rel = "noopener noreferrer";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      setDownloadError("Network error. Please try again.");
    } finally {
      setDownloading(false);
    }
  }, [saleId, fileInfo]);

  const effectiveOrderId = orderId || fileInfo?.orderId || null;

  const handleCopyOrder = useCallback(async () => {
    if (!effectiveOrderId) return;
    try {
      await navigator.clipboard.writeText(effectiveOrderId);
      setCopiedOrderId(true);
      window.setTimeout(() => setCopiedOrderId(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }, [effectiveOrderId]);

  return (
    <div
      ref={overlayRef}
      id="download-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Download your file"
      className="fixed inset-0 z-50"
      style={{
        background: "rgba(126, 126, 126, 0.733)",
        backdropFilter: "blur(2px)",
      }}
      onClick={(e) => {
        if (e.target === overlayRef.current && !downloading) onClose();
      }}
    >
      <div
        id="download-modal-panel"
        className="
          absolute bottom-0 sm:bottom-1/2 left-1/2 -translate-x-1/2 sm:translate-y-1/2 bg-white rounded-t-2xl sm:rounded-2xl
          w-full sm:max-w-md
          shadow-xl overflow-hidden max-h-[90vh] overflow-y-auto scrollbar-none
        "
      >
        <style>{`
          @keyframes dm-spin { to { transform: rotate(360deg); } }
          .dm-spinner {
            border-radius: 50%;
            animation: dm-spin 0.7s linear infinite;
            display: inline-block;
          }
        `}</style>

        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-neutral-100 gap-2">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[12px] font-medium font-general tracking-normal text-neutral-400">
              Download your file
            </span>
            <h2 className="text-sm font-semibold text-neutral-900 leading-snug truncate">
              {productTitle}
            </h2>
          </div>
          {!downloading && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close download modal"
              className="flex items-center justify-center rounded-full bg-neutral-100 hover:bg-neutral-200 transition-colors cursor-pointer p-1.5 shrink-0"
            >
              <HugeiconsIcon icon={Cancel01Icon} size={18} />
            </button>
          )}
        </div>

        <div className="px-5 py-5 flex flex-col gap-4">
          <div className="flex flex-col items-center gap-2 py-2">
            <HugeiconsIcon
              icon={CloudSavingDone01Icon}
              size={32}
              color="#165aa3ff"
            />
            <p className="text-sm font-semibold text-neutral-900 font-general">
              Your file is ready!
            </p>
            <p className="text-xs text-neutral-500 font-medium text-center font-general">
              Download your file below. The link is valid for{" "}
              <strong>1 hour</strong>.
            </p>
          </div>

          {effectiveOrderId && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-lg text-xs font-general">
              <span className="text-neutral-500 font-medium">Order ID</span>
              <div className="flex items-center gap-1.5 min-w-0">
                <code className="font-mono text-neutral-900 break-all">
                  {effectiveOrderId}
                </code>
                <button
                  type="button"
                  onClick={handleCopyOrder}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-200 hover:bg-neutral-300 text-neutral-800 cursor-pointer shrink-0"
                >
                  <HugeiconsIcon
                    icon={copiedOrderId ? CheckmarkCircle02Icon : Copy01Icon}
                    size={12}
                  />
                  <span>{copiedOrderId ? "Copied" : "Copy"}</span>
                </button>
              </div>
            </div>
          )}

          {infoLoading && (
            <div className="flex items-center justify-center py-3 gap-2 text-xs text-neutral-400 font-general">
              <span
                className="dm-spinner"
                style={{
                  width: 16,
                  height: 16,
                  border: "2px solid #e5e5e5",
                  borderTopColor: "#737373",
                }}
              />
              <p>Loading info</p>
            </div>
          )}

          {infoError && !infoLoading && (
            <div className="flex items-center gap-2 px-3 py-2.5 bg-amber-50 border border-amber-200 rounded-xl">
              <span className="text-base">⚠️</span>
              <p className="text-xs text-amber-800">
                {infoError === "Unauthorized"
                  ? "Your session has expired. Please refresh the page and try again."
                  : infoError}
              </p>
            </div>
          )}

          {fileInfo && !infoLoading && (
            <div className="flex items-center gap-3 p-3 bg-neutral-50 border border-neutral-200 rounded-lg">
              <HugeiconsIcon
                icon={FileFavouriteIcon}
                size={28}
                color="#3279c4ff"
              />
              <div className="flex flex-col gap-0.5 min-w-0">
                <p className="text-sm font-cabinet font-semibold text-neutral-900 truncate">
                  {fileInfo.fileName}
                </p>
                <div className="flex items-center gap-2 text-xs text-neutral-400">
                  <span className="px-1.5 py-0.5 bg-neutral-200 rounded text-[10px] font-semibold text-neutral-600 uppercase tracking-wide">
                    {fileInfo.fileType}
                  </span>
                  <span className="font-general font-medium">
                    {fileInfo.fileSize}
                  </span>
                </div>
              </div>
            </div>
          )}

          {!infoError && (
            <button
              id="dm-download-btn"
              type="button"
              onClick={handleDownload}
              disabled={downloading || infoLoading}
              className="
                w-full py-3.5 rounded-xl text-sm font-semibold font-general
                bg-blue-500 text-white
                hover:bg-blue-600 active:scale-[0.98]
                disabled:opacity-60 disabled:cursor-not-allowed
                transition-all duration-150 cursor-pointer
                flex items-center justify-center gap-2
              "
            >
              {downloading ? (
                <>
                  <span
                    className="dm-spinner"
                    style={{
                      width: 18,
                      height: 18,
                      border: "2px solid #ffffff55",
                      borderTopColor: "#fff",
                    }}
                  />
                  Preparing Download…
                </>
              ) : (
                <>
                  <HugeiconsIcon icon={Download01Icon} size={18} color="#fff" />
                  Download File
                </>
              )}
            </button>
          )}

          {downloadError && (
            <p className="text-[11px] text-red-500 text-center font-general font-medium">
              {downloadError}
            </p>
          )}

          <p className="text-[11px] text-neutral-400 text-center font-general font-medium">
            Secure link · expires in 1 hour · verified purchase access
          </p>
        </div>
      </div>
    </div>
  );
}
