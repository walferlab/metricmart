"use client";

import Image from "next/image";
import { useState } from "react";
import { getOptimizedImageUrl } from "@/lib/products/images";

const ImageCarousel = ({ images = [] }: { images?: string[] }) => {
  const [selectedIndex, setSelectedIndex] = useState(0);

  const safeImages = Array.isArray(images) ? images : [];

  if (safeImages.length === 0) {
    return (
      <div className="flex flex-col gap-4 p-2">
        <div className="w-full sm:w-sm aspect-square border border-gray-400 rounded-lg bg-gray-300 flex items-center justify-center">
          <span className="text-gray-500 font-general font-medium">No Image</span>
        </div>
      </div>
    );
  }

  const activeUrl =
    getOptimizedImageUrl(safeImages[selectedIndex], {
      width: 900,
      height: 900,
      quality: 80,
      resize: "cover",
    }) ?? safeImages[selectedIndex];

  return (
    <div className="flex flex-col gap-4 p-2">
      <div className="w-full sm:w-sm aspect-square border border-gray-400 rounded-2xl bg-gray-200 overflow-hidden relative">
        <Image
          src={activeUrl}
          alt="Product preview"
          width={900}
          height={900}
          unoptimized
          priority
          decoding="async"
          className="w-full h-full object-cover"
        />
      </div>

      {/* Thumbnails row always visible under main image; scrollbar hidden */}
      <div className="flex flex-row gap-2 items-center overflow-x-auto scrollbar-none max-w-full">
        {safeImages.map((imgUrl, index) => {
          const thumbUrl =
            getOptimizedImageUrl(imgUrl, {
              width: 160,
              height: 160,
              quality: 70,
              resize: "cover",
            }) ?? imgUrl;

          return (
            <button
              type="button"
              key={`${imgUrl}-${index}`}
              onClick={() => setSelectedIndex(index)}
              className={`flex max-w-20 w-20 rounded-lg aspect-square border-2 cursor-pointer overflow-hidden shrink-0 ${
                selectedIndex === index
                  ? "border-blue-400"
                  : "border-gray-300 bg-gray-200"
              }`}
            >
              <Image
                src={thumbUrl}
                alt={`Thumbnail ${index + 1}`}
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
    </div>
  );
};

export default ImageCarousel;
