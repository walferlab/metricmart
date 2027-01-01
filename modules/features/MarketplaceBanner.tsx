"use client";

import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight01Icon,
  InstagramIcon,
  RupeeShieldIcon,
  Store01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { trackButtonClick } from "@/lib/analytics";

const SHOWCASE_PANELS = [
  {
    src: "/mockups/1st-image.png",
    alt: "Metricmart checkout confirmation showing Paid via UPI and unlocked PDF download",
    icon: RupeeShieldIcon,
    title: "Instant Payments & Claims",
    description: "Pay via UPI or claim free files with immediate access.",
    delayClass: "mm-reveal-delay-1",
  },
  {
    src: "/mockups/2nd-image.png",
    alt: "Instagram comment auto reply sending a Metricmart checkout link in DMs",
    icon: InstagramIcon,
    title: "Automated Instagram Sales",
    description: "Reply to Reel comments with direct checkout links in DMs.",
    delayClass: "mm-reveal-delay-2",
  },
  {
    src: "/mockups/3rd-image.png",
    alt: "Creator storefront link with digital products and verified buyer rating",
    icon: Store01Icon,
    title: "Creator Storefronts",
    description: "Share one clean link backed by verified buyer ratings.",
    delayClass: "mm-reveal-delay-3",
  },
] as const;

export default function MarketplaceBanner() {
  const scrollToCreators = () => {
    trackButtonClick({
      label: "hero_for_creators",
      location: "home_hero",
      destination: "#creator-banner",
    });
    const target = document.getElementById("creator-banner");
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <section
      aria-label="Metricmart introduction"
      className="w-full bg-white px-4 sm:px-6 pb-4"
    >
      {/* Editorial Hero Copy */}
      <div className="max-w-3xl mx-auto text-center pt-12 sm:pt-20 pb-10 sm:pb-12 mm-reveal">
        <h1 className="text-[36px] sm:text-6xl font-bold tracking-[-0.04em] leading-[1.06] text-[#0A0D14]">
          Digital products.
          <br />
          <span className="text-[#0071E3]">Instant delivery.</span>
        </h1>

        <p className="text-[15px] sm:text-lg font-medium text-[#3A3D45] max-w-xl mx-auto mt-4 leading-relaxed">
          Buy creator templates, guides, and courses ready for immediate
          download, or sell directly from your storefront and Instagram DMs.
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
            onClick={scrollToCreators}
            className="rounded-full text-sm font-semibold text-[#0071E3] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap py-2"
          >
            <span>For Creators</span>
            <HugeiconsIcon
              icon={ArrowRight01Icon}
              size={15}
              strokeWidth={1.9}
            />
          </button>
        </div>
      </div>

      {/* 3 Edge-to-Edge White Mockup Showcase Cards */}
      <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 items-stretch">
        {SHOWCASE_PANELS.map((panel) => (
          <article
            key={panel.src}
            className={`rounded-2xl overflow-hidden bg-white border border-black/[0.08] shadow-[0_2px_12px_rgba(15,23,42,0.05)] hover:shadow-[0_12px_28px_rgba(15,23,42,0.08)] transition-shadow flex flex-col ${panel.delayClass}`}
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-white border-b border-black/[0.05]">
              <Image
                src={panel.src}
                alt={panel.alt}
                fill
                unoptimized
                priority
                sizes="(max-width: 768px) 100vw, 33vw"
                className="object-cover object-top"
              />
            </div>

            <div className="p-5 flex flex-col gap-1.5 flex-1">
              <h2 className="inline-flex items-center gap-2 text-[17px] font-bold tracking-[-0.015em] text-[#0A0D14] leading-snug">
                <HugeiconsIcon
                  icon={panel.icon}
                  size={18}
                  strokeWidth={1.85}
                  className="text-[#0071E3] shrink-0"
                />
                <span>{panel.title}</span>
              </h2>
              <p className="text-sm font-medium text-[#3A3D45] leading-relaxed">
                {panel.description}
              </p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
