"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { trackButtonClick } from "@/lib/analytics";

const SHOWCASE_PANELS = [
  {
    src: "/mockups/1st-image.png",
    alt: "Metricmart checkout confirmation showing Paid via UPI and unlocked PDF download",
    title: "Instant UPI & free claims",
    description: "Files unlock right after checkout.",
    delayClass: "mm-reveal-delay-1",
  },
  {
    src: "/mockups/2nd-image.png",
    alt: "Instagram comment auto-reply sending a Metricmart checkout link in DMs",
    title: "Sell in Instagram DMs",
    description: "Auto-reply to comments with checkout links.",
    delayClass: "mm-reveal-delay-2",
  },
  {
    src: "/mockups/3rd-image.png",
    alt: "Creator storefront link with digital products and verified buyer rating",
    title: "One link for every asset",
    description: "Clean storefronts with verified buyer reviews.",
    delayClass: "mm-reveal-delay-3",
  },
] as const;

export default function MarketplaceBanner() {
  const scrollToSelling = () => {
    trackButtonClick({
      label: "hero_how_selling_works",
      location: "home_hero",
      destination: "#how-selling-works",
    });
    const target = document.getElementById("how-selling-works");
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <section
      aria-label="Metricmart introduction"
      className="w-full bg-white px-4 sm:px-6"
    >
      {/* Editorial Hero Copy */}
      <div className="max-w-3xl mx-auto text-center pt-14 sm:pt-20 pb-10 sm:pb-12 mm-reveal">
        <h1 className="text-4xl sm:text-6xl font-bold tracking-[-0.04em] leading-[1.06] text-[#1D1D1F]">
          Digital products.
          <br />
          <span className="text-[#6E6E73]">Instant delivery.</span>
        </h1>

        <p className="text-base sm:text-lg font-medium text-[#424245] max-w-xl mx-auto mt-5 leading-relaxed">
          Discover creator-made templates, guides, and courses — download in
          seconds, or sell directly from your storefront and Instagram DMs.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-4 sm:gap-6">
          <Link
            href="/discover"
            onClick={() =>
              trackButtonClick({
                label: "hero_explore_marketplace",
                location: "home_hero",
                destination: "/discover",
              })
            }
            className="rounded-full bg-[#0071E3] hover:bg-[#0077ED] text-white px-7 py-3.5 text-sm font-semibold transition-colors whitespace-nowrap inline-flex items-center justify-center"
          >
            Explore Marketplace
          </Link>

          <button
            type="button"
            onClick={scrollToSelling}
            className="rounded-full text-sm font-semibold text-[#0071E3] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap py-2"
          >
            <span>How Selling Works</span>
            <HugeiconsIcon
              icon={ArrowRight01Icon}
              size={15}
              strokeWidth={1.9}
            />
          </button>
        </div>
      </div>

      {/* 3-Panel Mockup Showcase Stage */}
      <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 items-stretch">
        {SHOWCASE_PANELS.map((panel) => (
          <article
            key={panel.src}
            className={`bg-[#F5F5F7] rounded-3xl p-2 sm:p-2.5 border border-black/[0.05] overflow-hidden flex flex-col ${panel.delayClass}`}
          >
            <div className="relative w-full aspect-[8/5] rounded-[16px] sm:rounded-[14px] overflow-hidden bg-white">
              <Image
                src={panel.src}
                alt={panel.alt}
                fill
                unoptimized
                priority
                sizes="(max-width: 768px) 100vw, 33vw"
                className="object-cover object-center"
              />
            </div>

            <div className="px-3 pt-4 pb-3 sm:px-3.5 sm:pt-4 sm:pb-3.5 flex flex-col gap-1 flex-1">
              <h2 className="text-[15px] font-bold tracking-[-0.015em] text-[#1D1D1F] leading-snug">
                {panel.title}
              </h2>
              <p className="text-[13px] font-medium text-[#6E6E73] leading-relaxed">
                {panel.description}
              </p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
