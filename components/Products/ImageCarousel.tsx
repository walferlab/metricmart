"use client";

import Image from "next/image";
import { useState } from "react";
import { PackageIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { getOptimizedImageUrl } from "@/lib/products/images";

const ImageCarousel = ({ images = [] }: { images?: string[] }) => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const safeImages = Array.isArray(images) ? images : [];

  if (safeImages.length === 0) {
    return (
      <div className="w-full aspect-square rounded-3xl bg-surface-secondary border border-black/[0.06] flex items-center justify-center text-ink-muted">
        <HugeiconsIcon icon={PackageIcon} size={40} strokeWidth={1.5} />
      </div>
    );
  }

  const activeUrl =
    getOptimizedImageUrl(safeImages[selectedIndex], {
      width: 1000,
      height: 1000,
      quality: 85,
      resize: "cover",
    }) ?? safeImages[selectedIndex];

  return (
    <div className="flex flex-col gap-3">
      <div className="w-full aspect-square rounded-3xl bg-surface-secondary border border-black/[0.06] overflow-hidden relative">
        <Image
          src={activeUrl}
          alt="Product preview"
          width={1000}
          height={1000}
          unoptimized
          priority
          decoding="async"
          className="w-full h-full object-cover"
        />
      </div>

      {safeImages.length > 1 && (
        <div className="flex flex-row gap-3 items-center overflow-x-auto scrollbar-none p-2 -m-2">
          {safeImages.map((imgUrl, index) => {
            const thumbUrl =
              getOptimizedImageUrl(imgUrl, {
                width: 160,
                height: 160,
                quality: 75,
                resize: "cover",
              }) ?? imgUrl;
            const isActive = selectedIndex === index;

            return (
              <button
                type="button"
                key={`${imgUrl}-${index}`}
                onClick={() => setSelectedIndex(index)}
                aria-label={`View image ${index + 1}`}
                aria-pressed={isActive}
                className={`w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl overflow-hidden shrink-0 cursor-pointer transition-colors bg-surface-secondary border-2 ${
                  isActive
                    ? "border-[#1D1D1F] opacity-100"
                    : "border-black/[0.08] opacity-70 hover:opacity-100"
                }`}
              >
                <Image
                  src={thumbUrl}
                  alt={`Preview ${index + 1}`}
                  width={160}
                  height={160}
                  unoptimized
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ImageCarousel;
