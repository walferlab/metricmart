import {
  ArrowUpRight01Icon,
  CheckmarkBadge01Icon,
  Download02Icon,
  QrCodeIcon,
  RupeeShieldIcon,
  StarIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

export default function FeatureBento() {
  return (
    <section
      id="how-selling-works"
      aria-labelledby="bento-heading"
      className="w-full py-12 sm:py-16 scroll-mt-20"
    >
      <div className="flex flex-col gap-2 mb-8">
        <h2
          id="bento-heading"
          className="text-2xl sm:text-4xl font-bold tracking-[-0.035em] text-[#1D1D1F] leading-tight"
        >
          Built for buyers. Made for creators.
        </h2>
        <p className="text-sm sm:text-base font-medium text-[#6E6E73] max-w-2xl">
          Everything you need to download digital work reliably or launch your
          own storefront with automated delivery.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Card 1 — Large */}
        <div className="md:col-span-7 bg-[#F5F5F7] rounded-3xl p-7 sm:p-8 flex flex-col justify-between gap-7">
          <div className="flex flex-col gap-2 max-w-lg">
            <h3 className="text-xl sm:text-2xl font-bold tracking-[-0.025em] text-[#1D1D1F]">
              Instant Access, Always Saved.
            </h3>
            <p className="text-sm sm:text-[15px] font-medium text-[#424245] leading-relaxed">
              Both paid UPI purchases and free claims are saved straight to your
              Orders library for permanent re-downloads whenever you need them.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-black/[0.06] px-4 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-sm font-semibold text-[#1D1D1F] truncate">
                Creator Reels Checklist
              </span>
              <span className="text-xs font-semibold text-[#0071E3] bg-[#0071E3]/[0.08] px-2.5 py-0.5 rounded-full shrink-0">
                Free
              </span>
            </div>
            <span className="h-8 px-4 rounded-full bg-[#1D1D1F] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 select-none">
              <HugeiconsIcon
                icon={Download02Icon}
                size={13}
                strokeWidth={1.8}
              />
              <span>Download</span>
            </span>
          </div>
        </div>

        {/* Card 2 — Narrow */}
        <div className="md:col-span-5 bg-[#F5F5F7] rounded-3xl p-7 sm:p-8 flex flex-col justify-between gap-7">
          <div className="flex flex-col gap-2">
            <h3 className="text-xl sm:text-2xl font-bold tracking-[-0.025em] text-[#1D1D1F]">
              Verified Reviews Only.
            </h3>
            <p className="text-sm sm:text-[15px] font-medium text-[#424245] leading-relaxed">
              Only real buyers who claimed or bought a product can rate it,
              posted anonymously as Verified Buyer with zero personal info
              exposed.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-black/[0.06] px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-0.5" aria-hidden="true">
              {Array.from({ length: 5 }).map((_, idx) => (
                <HugeiconsIcon
                  key={idx}
                  icon={StarIcon}
                  size={15}
                  strokeWidth={1.7}
                  className="text-amber-500 fill-amber-500"
                />
              ))}
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D1D1F] whitespace-nowrap">
              <HugeiconsIcon
                icon={CheckmarkBadge01Icon}
                size={14}
                strokeWidth={1.8}
                className="text-[#0071E3]"
              />
              Verified Buyer
            </span>
          </div>
        </div>

        {/* Card 3 — Narrow */}
        <div className="md:col-span-5 bg-[#F5F5F7] rounded-3xl p-7 sm:p-8 flex flex-col justify-between gap-7">
          <div className="flex flex-col gap-2">
            <h3 className="text-xl sm:text-2xl font-bold tracking-[-0.025em] text-[#1D1D1F]">
              Zero-Friction Checkout.
            </h3>
            <p className="text-sm sm:text-[15px] font-medium text-[#424245] leading-relaxed">
              Built for India — fast UPI and card checkout powered by Cashfree
              with instant confirmation and QR sharing on every listing.
            </p>
          </div>

          <div className="flex items-center gap-6 text-[#424245] pt-1">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#1D1D1F]">
              <HugeiconsIcon
                icon={RupeeShieldIcon}
                size={20}
                strokeWidth={1.6}
                className="text-[#1D1D1F]"
              />
              UPI &amp; cards
            </span>
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#1D1D1F]">
              <HugeiconsIcon
                icon={QrCodeIcon}
                size={20}
                strokeWidth={1.6}
                className="text-[#1D1D1F]"
              />
              QR sharing
            </span>
          </div>
        </div>

        {/* Card 4 — Large */}
        <div className="md:col-span-7 bg-[#F5F5F7] rounded-3xl p-7 sm:p-8 flex flex-col justify-between gap-7">
          <div className="flex flex-col gap-2 max-w-lg">
            <h3 className="text-xl sm:text-2xl font-bold tracking-[-0.025em] text-[#1D1D1F]">
              Sell Assets. Automate DMs.
            </h3>
            <p className="text-sm sm:text-[15px] font-medium text-[#424245] leading-relaxed">
              Upload PDFs, templates, or courses in Metricmart Seller Studio,
              get a clean storefront handle, and connect Instagram to auto-DM
              checkout links whenever someone comments on your Reels.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[#6E6E73]">
              sellers.metricmart.in
            </span>
            <a
              href="https://sellers.metricmart.in"
              className="rounded-full text-sm font-semibold text-[#0071E3] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Open Seller Studio</span>
              <HugeiconsIcon
                icon={ArrowUpRight01Icon}
                size={15}
                strokeWidth={1.9}
              />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
