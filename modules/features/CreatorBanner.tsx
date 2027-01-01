import { ArrowUpRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

export default function CreatorBanner() {
  return (
    <section
      id="creator-banner"
      aria-label="Start selling on Metricmart"
      className="w-full max-w-6xl mx-auto rounded-3xl bg-[#0D1117] text-white px-8 py-12 sm:px-14 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 scroll-mt-24"
    >
      <div className="flex flex-col items-start">
        <h2 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-white leading-tight">
          Sell assets. Automate DMs.
        </h2>
        <p className="text-base font-medium text-[#CBD5E1] max-w-lg mt-2 leading-relaxed">
          Launch your Metricmart storefront in minutes, accept instant payments,
          and deliver digital files automatically.
        </p>
      </div>

      <a
        href="https://sellers.metricmart.in"
        className="rounded-full bg-white text-[#0A0D14] hover:bg-white/90 px-7 py-3.5 text-sm font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 whitespace-nowrap"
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
