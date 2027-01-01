import { ArrowUpRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

export default function CreatorBanner() {
  return (
    <section
      aria-label="Start selling on Metricmart"
      className="w-full max-w-6xl mx-auto rounded-3xl bg-[#1D1D1F] text-white px-8 py-14 sm:px-14 sm:py-16 flex flex-col md:flex-row items-start md:items-center justify-between gap-8"
    >
      <div className="flex flex-col items-start">
        <span className="text-xs font-semibold tracking-widest text-white/60 uppercase">
          For creators
        </span>
        <h2 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-white mt-2">
          Sell assets. Automate DMs.
        </h2>
        <p className="text-base font-medium text-white/75 max-w-lg mt-2 leading-relaxed">
          Launch your Metricmart storefront in minutes, accept instant payments,
          and deliver files automatically.
        </p>
      </div>

      <a
        href="https://sellers.metricmart.in"
        className="rounded-full bg-white text-[#1D1D1F] hover:bg-white/90 px-7 py-3.5 text-sm font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 whitespace-nowrap"
      >
        <span>Start Selling</span>
        <HugeiconsIcon
          icon={ArrowUpRight01Icon}
          size={15}
          strokeWidth={1.9}
        />
      </a>
    </section>
  );
}
