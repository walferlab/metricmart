"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight01Icon,
  CheckmarkCircle02Icon,
  File02Icon,
  QrCodeIcon,
  ShoppingBag01Icon,
  SparklesIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { trackButtonClick } from "@/lib/analytics";

type AudienceTab = "buyer" | "creator";

export default function MarketplaceBanner() {
  const [audience, setAudience] = useState<AudienceTab>("buyer");

  const isBuyer = audience === "buyer";

  return (
    <section
      aria-label="How Metricmart works"
      className="w-full py-4 sm:py-6 flex flex-col gap-6"
    >
      {/* Centered Editorial Header + Toggle (inspired by reference design) */}
      <div className="flex flex-col items-center text-center gap-3 max-w-xl mx-auto px-2">
        <h1 className="text-2xl sm:text-3xl font-general font-bold tracking-tight text-neutral-900 leading-[1.15]">
          Digital files built for speed,
          <br />
          <span className="font-cabinet italic font-semibold text-blue-600">
            {isBuyer ? "ready when you are" : "yours to publish"}
          </span>
        </h1>

        <p className="text-xs sm:text-sm font-general font-medium text-neutral-500 leading-relaxed max-w-md">
          {isBuyer
            ? "Browse practical templates, study packs, and code kits with instant UPI checkout and private downloads."
            : "Upload your PDFs or zip bundles, set your own price, and share a ready checkout page in minutes."}
        </p>

        <div
          role="tablist"
          aria-label="Marketplace view"
          className="inline-flex items-center p-1 rounded-full bg-neutral-100 border border-neutral-200/80 mt-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={isBuyer}
            onClick={() => {
              setAudience("buyer");
              trackButtonClick({
                label: "banner_tab_buyer",
                location: "home_hero",
              });
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-general font-semibold transition-all cursor-pointer ${
              isBuyer
                ? "bg-white text-neutral-900 shadow-xs"
                : "text-neutral-500 hover:text-neutral-800"
            }`}
          >
            Buyer
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isBuyer}
            onClick={() => {
              setAudience("creator");
              trackButtonClick({
                label: "banner_tab_creator",
                location: "home_hero",
              });
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-general font-semibold transition-all cursor-pointer ${
              !isBuyer
                ? "bg-white text-neutral-900 shadow-xs"
                : "text-neutral-500 hover:text-neutral-800"
            }`}
          >
            Creator
          </button>
        </div>
      </div>

      {/* 4-Card Asymmetric Bento Grid with Tactile UI Mockups */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 sm:gap-4 w-full">
        {/* Card 1: Wide Left (Cool Slate-Blue Tint) */}
        <div className="md:col-span-7 relative rounded-2xl bg-gradient-to-br from-[#F0F4FB] via-[#ECF1FA] to-[#E1E9F7] border border-blue-200/50 p-5 sm:p-6 overflow-hidden min-h-[260px] sm:min-h-[285px] flex flex-col justify-between">
          <div className="relative z-10 max-w-[230px]">
            <h2 className="text-base sm:text-lg font-general font-bold tracking-tight text-neutral-900">
              {isBuyer ? "Browse curated packs" : "Upload your asset"}
            </h2>
            <p className="text-xs font-general font-medium text-neutral-500 mt-1 leading-relaxed">
              {isBuyer
                ? "Preview screenshots, file format, and price upfront."
                : "Add your cover images, PDF or ZIP file, and pricing."}
            </p>
          </div>

          {/* Minimal Phone Mockup + Overlapping Floating Spec Card */}
          <div className="relative mt-4 sm:mt-0 h-44 sm:h-48 w-full flex items-end justify-end">
            {/* Minimal Phone Screen */}
            <div className="w-44 sm:w-48 h-48 translate-y-4 rounded-t-[24px] border-[4px] border-neutral-900 bg-white p-2.5 shadow-md flex flex-col gap-2">
              <div className="mx-auto w-12 h-2.5 rounded-full bg-neutral-900" />
              <div className="flex items-center justify-between text-[10px] font-general font-semibold text-neutral-800 px-0.5">
                <span>{isBuyer ? "Asset Preview" : "New Product"}</span>
                <span className="text-blue-600">{isBuyer ? "₹199" : "Live"}</span>
              </div>
              <div className="flex-1 rounded-xl bg-gradient-to-br from-blue-50 via-slate-50 to-indigo-50 border border-blue-100 p-2.5 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="px-1.5 py-0.5 rounded bg-white text-[9px] font-general font-semibold text-neutral-700 border border-neutral-200/70">
                    {isBuyer ? "Notion + PDF" : "PDF · 14 MB"}
                  </span>
                  <HugeiconsIcon icon={SparklesIcon} size={12} className="text-blue-600" />
                </div>
                <div className="flex flex-col gap-1">
                  <div className="h-2 w-4/5 rounded bg-neutral-800/80" />
                  <div className="h-1.5 w-3/5 rounded bg-neutral-400/60" />
                </div>
              </div>
            </div>

            {/* Overlapping Floating Details Card */}
            <div className="absolute left-0 sm:left-4 bottom-2 w-52 sm:w-56 rounded-xl bg-white border border-black/[0.06] shadow-[0_12px_30px_rgba(15,23,42,0.08)] p-2.5 flex flex-col divide-y divide-neutral-100 z-10">
              <div className="flex items-center gap-2 pb-2">
                <div className="w-6 h-6 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <HugeiconsIcon icon={File02Icon} size={13} />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-general font-semibold text-neutral-900 truncate">
                    {isBuyer ? "System Design Notes" : "study-guide-v2.pdf"}
                  </p>
                  <p className="text-[10px] font-general font-medium text-neutral-400 truncate">
                    {isBuyer ? "PDF · Instant unlock" : "Private bucket stored"}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 text-[10px] font-general font-medium text-neutral-600">
                <span>{isBuyer ? "Price" : "Category"}</span>
                <span className="font-semibold text-neutral-900">
                  {isBuyer ? "₹199 INR" : "Study Notes"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Card 2: Narrow Right (Richer Cobalt / Indigo Tint) */}
        <div className="md:col-span-5 relative rounded-2xl bg-gradient-to-br from-[#EAEEFF] via-[#E2E8FF] to-[#D4DEFF] border border-blue-300/60 p-5 sm:p-6 overflow-hidden min-h-[260px] sm:min-h-[285px] flex flex-col justify-between">
          <div>
            <h2 className="text-base sm:text-lg font-general font-bold tracking-tight text-neutral-900">
              {isBuyer ? "Pay with any UPI app" : "Built-in UPI checkout"}
            </h2>
            <p className="text-xs font-general font-medium text-neutral-600 mt-1 leading-relaxed">
              {isBuyer
                ? "Zero friction checkout verified server-side."
                : "Accept GPay, PhonePe, or Paytm on every listing."}
            </p>
          </div>

          {/* Tilted Floating Product/Checkout Card */}
          <div className="relative mt-4 flex items-center justify-center">
            <div className="w-full max-w-[260px] -rotate-2 rounded-2xl bg-white border border-black/[0.06] shadow-[0_14px_34px_rgba(37,99,235,0.10)] p-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-6 h-6 rounded-full bg-blue-600 text-white text-[10px] font-cabinet font-bold flex items-center justify-center shrink-0">
                    M
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-general font-bold text-neutral-900 truncate">
                      {isBuyer ? "Creator Kit Pro" : "Order #MM-4821"}
                    </p>
                    <p className="text-[10px] font-general font-medium text-neutral-400">
                      {isBuyer ? "UPI · Verified" : "Paid via Cashfree"}
                    </p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-general font-semibold shrink-0">
                  Paid
                </span>
              </div>

              {/* 3 clean mini asset thumbnails */}
              <div className="grid grid-cols-3 gap-1.5">
                <div className="h-12 rounded-lg bg-slate-100 border border-slate-200/70 p-1.5 flex flex-col justify-between">
                  <div className="w-3 h-3 rounded bg-blue-600/20" />
                  <div className="h-1.5 w-full rounded bg-slate-300" />
                </div>
                <div className="h-12 rounded-lg bg-blue-50 border border-blue-200/60 p-1.5 flex flex-col justify-between">
                  <div className="w-3 h-3 rounded bg-blue-600" />
                  <div className="h-1.5 w-4/5 rounded bg-blue-200" />
                </div>
                <div className="h-12 rounded-lg bg-neutral-900 p-1.5 flex flex-col justify-between">
                  <div className="w-3 h-3 rounded bg-white/20" />
                  <div className="h-1.5 w-3/4 rounded bg-white/40" />
                </div>
              </div>

              <div className="flex items-center justify-between pt-0.5 text-[11px] font-general">
                <span className="text-neutral-500 font-medium">
                  {isBuyer ? "Instant file unlock" : "Credited to wallet"}
                </span>
                <span className="font-bold text-neutral-900">₹249</span>
              </div>
            </div>
          </div>
        </div>

        {/* Card 3: Narrow Left (Richer Mint Tint) */}
        <div className="md:col-span-5 relative rounded-2xl bg-gradient-to-br from-[#E2F7ED] via-[#D9F4E7] to-[#C8EEDB] border border-emerald-300/60 p-5 sm:p-6 overflow-hidden min-h-[260px] sm:min-h-[285px] flex flex-col justify-between">
          <div>
            <h2 className="text-base sm:text-lg font-general font-bold tracking-tight text-neutral-900">
              {isBuyer ? "Access anytime" : "Live sales ledger"}
            </h2>
            <p className="text-xs font-general font-medium text-neutral-600 mt-1 leading-relaxed">
              {isBuyer
                ? "All your purchased files stay organized in Orders."
                : "See every purchase and asset download in real time."}
            </p>
          </div>

          {/* Phone Screen with Overlapping Feed Rows */}
          <div className="relative mt-4 flex items-end justify-center h-40 sm:h-44">
            <div className="w-56 sm:w-60 h-44 translate-y-4 rounded-t-[24px] border-[4px] border-neutral-900 bg-white p-3 shadow-md flex flex-col gap-2">
              <div className="mx-auto w-12 h-2.5 rounded-full bg-neutral-900" />
              <div className="flex items-center justify-between text-[11px] font-general font-bold text-neutral-900">
                <span>{isBuyer ? "Orders" : "Sales"}</span>
                <HugeiconsIcon icon={ShoppingBag01Icon} size={13} className="text-neutral-500" />
              </div>
              <div className="flex items-center gap-2 text-[10px] font-general font-semibold border-b border-neutral-100 pb-1.5">
                <span className="text-neutral-900">All</span>
                <span className="text-neutral-400">
                  {isBuyer ? "Downloads" : "Settled"}
                </span>
              </div>

              {/* Pop-out card */}
              <div className="-mx-5 rounded-xl bg-white border border-black/[0.06] shadow-[0_8px_24px_rgba(15,23,42,0.08)] px-3 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-6 h-6 rounded-md bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <HugeiconsIcon icon={CheckmarkCircle02Icon} size={13} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-general font-semibold text-neutral-900 truncate">
                      {isBuyer ? "UI Starter Kit" : "+ ₹199 · UI Kit"}
                    </p>
                    <p className="text-[10px] font-general font-medium text-neutral-400 truncate">
                      {isBuyer ? "Ready to download" : "Verified order"}
                    </p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-neutral-900 text-white text-[9px] font-general font-semibold shrink-0">
                  {isBuyer ? "Get PDF" : "Paid"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Card 4: Wide Right (Soft Warm Violet Tint) */}
        <div className="md:col-span-7 relative rounded-2xl bg-gradient-to-br from-[#F4EFF8] via-[#EEE8F4] to-[#E3DBEE] border border-purple-200/60 p-5 sm:p-6 overflow-hidden min-h-[260px] sm:min-h-[285px] flex flex-col justify-between">
          {/* Mockup Area Top-Right */}
          <div className="relative h-36 sm:h-40 w-full flex items-start justify-end">
            {/* Background Detail Card */}
            <div className="w-44 sm:w-48 rounded-xl bg-white border border-black/[0.06] shadow-xs p-3 flex flex-col gap-1.5 mr-4 sm:mr-28">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-general font-bold text-neutral-900">
                  {isBuyer ? "Order Receipt" : "Share Product"}
                </span>
                <HugeiconsIcon icon={QrCodeIcon} size={13} className="text-blue-600" />
              </div>
              <p className="text-[10px] font-general font-medium text-neutral-400">
                {isBuyer ? "ID: MM-2026-9041" : "metricmart.in/a/kit"}
              </p>
              <div className="mt-1 h-10 rounded-lg bg-neutral-50 border border-neutral-200/70 flex items-center px-2 gap-2">
                <div className="w-5 h-5 rounded bg-neutral-900 text-white text-[9px] font-cabinet font-bold flex items-center justify-center shrink-0">
                  M
                </div>
                <div className="h-1.5 w-20 rounded bg-neutral-300" />
              </div>
            </div>

            {/* Overlapping Foreground Verification Card */}
            <div className="absolute right-0 bottom-1 w-56 sm:w-64 rounded-xl bg-white border border-black/[0.06] shadow-[0_14px_32px_rgba(15,23,42,0.09)] p-3 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[10px] font-general font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                  <HugeiconsIcon icon={CheckmarkCircle02Icon} size={11} />
                  <span>{isBuyer ? "Verified Order" : "Direct Link & QR"}</span>
                </span>
                <span className="text-[10px] font-general font-semibold text-neutral-400">
                  100% Digital
                </span>
              </div>
              <p className="text-[11px] font-general font-medium text-neutral-700 leading-snug">
                {isBuyer
                  ? "Every purchase includes a tracked Order ID and instant access."
                  : "Every listing gets a custom QR card and clean share URL."}
              </p>
            </div>
          </div>

          {/* Text Bottom-Left */}
          <div className="relative z-10 max-w-sm pt-2">
            <h2 className="text-base sm:text-lg font-general font-bold tracking-tight text-neutral-900">
              {isBuyer ? "Verified order tracking" : "Ready to share anywhere"}
            </h2>
            <p className="text-xs font-general font-medium text-neutral-500 mt-1 leading-relaxed">
              {isBuyer
                ? "Real backend order IDs and secure time-limited download links."
                : "Share your product link or QR code on Instagram, X, or WhatsApp."}
            </p>
          </div>
        </div>
      </div>

      {/* Subtle Bottom Action Links */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link
          href={isBuyer ? "/discover" : "https://sellers.metricmart.in/"}
          onClick={() =>
            trackButtonClick({
              label: isBuyer ? "hero_browse_products" : "hero_start_selling",
              location: "home_hero",
              destination: isBuyer ? "/discover" : "https://sellers.metricmart.in/",
            })
          }
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs sm:text-sm font-general font-semibold bg-blue-600 text-white hover:bg-blue-700 shadow-sm shadow-blue-600/20 transition-colors"
        >
          <span>{isBuyer ? "Browse all products" : "Start selling"}</span>
          <HugeiconsIcon icon={ArrowRight01Icon} size={15} />
        </Link>
        <Link
          href={isBuyer ? "https://sellers.metricmart.in/" : "/discover"}
          onClick={() =>
            trackButtonClick({
              label: isBuyer ? "hero_sell_files" : "hero_explore_catalog",
              location: "home_hero",
              destination: isBuyer ? "https://sellers.metricmart.in/" : "/discover",
            })
          }
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-full text-xs sm:text-sm font-general font-semibold bg-neutral-100 text-neutral-800 hover:bg-neutral-200 transition-colors"
        >
          {isBuyer ? "Sell your files" : "Explore catalog"}
        </Link>
      </div>
    </section>
  );
}
