"use client";

import { memo, useCallback, useMemo, useState } from "react";
import {
  ArrowRight01Icon,
  PackageIcon,
  StarIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Image from "next/image";
import Link from "next/link";
import { getOptimizedImageUrl } from "@/lib/products/images";
import { trackSelectItem } from "@/lib/analytics";
import type { ProductPricingType } from "@/lib/products/types";

export interface ProductCardProps {
  id: string;
  title: string;
  image?: string | null;
  price: number;
  discount?: number | string | null;
  pricingType?: ProductPricingType;
  suggestedPrice?: number | null;
  avgRating?: number | null;
  reviewCount?: number;
  category?: string | null;
  storeName?: string | null;
  storeHandle?: string | null;
  priority?: boolean;
  listId?: string;
  listName?: string;
  index?: number;
}

const ProductCard = memo(function ProductCard({
  id,
  title,
  image,
  price,
  discount,
  pricingType,
  avgRating = null,
  reviewCount = 0,
  category,
  storeName,
  storeHandle,
  priority = false,
  listId,
  listName,
  index,
}: ProductCardProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const optimizedImage = useMemo(
    () =>
      getOptimizedImageUrl(image, {
        width: 560,
        height: 560,
        quality: 82,
        resize: "cover",
      }),
    [image]
  );

  const imgError = Boolean(optimizedImage && failedUrl === optimizedImage);
  const isPwyw = pricingType === "pay_what_you_want";
  const isFree = pricingType === "free" || (!isPwyw && Number(price) <= 0);

  const discountLabel = useMemo(() => {
    if (isFree || isPwyw) return null;
    if (discount === null || discount === undefined) return null;
    if (typeof discount === "number") {
      return discount > 0 ? `${discount}% off` : null;
    }
    const trimmed = String(discount).trim();
    return trimmed && trimmed !== "0" && trimmed !== "0%"
      ? `${trimmed} off`
      : null;
  }, [discount, isFree, isPwyw]);

  const handleSelect = useCallback(() => {
    trackSelectItem({
      listId: listId || "catalog",
      listName: listName || "Catalog",
      item: {
        item_id: id,
        item_name: title,
        item_category: category ?? undefined,
        price,
        index,
      },
    });
  }, [listId, listName, id, title, category, price, index]);

  const cleanHandle = storeHandle?.trim().replace(/^@+/, "") || null;
  const displayStoreName =
    storeName?.trim().replace(/^@+/, "") || cleanHandle || null;
  const hasRating =
    avgRating !== null && avgRating !== undefined && reviewCount > 0;

  return (
    <article className="flex flex-col h-full min-w-0 group">
      <Link
        href={`/a/${id}`}
        onClick={handleSelect}
        className="flex flex-col h-full min-w-0"
      >
        <div className="aspect-square w-full overflow-hidden rounded-2xl bg-[#F5F5F7] border border-black/[0.06] flex items-center justify-center relative">
          {imgError || !optimizedImage ? (
            <div className="text-ink-muted flex items-center justify-center">
              <HugeiconsIcon icon={PackageIcon} size={28} strokeWidth={1.5} />
            </div>
          ) : (
            <Image
              src={optimizedImage}
              alt={title}
              width={560}
              height={560}
              unoptimized
              priority={priority}
              loading={priority ? "eager" : "lazy"}
              decoding="async"
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
              className="w-full h-full object-cover object-center"
              onError={() => setFailedUrl(optimizedImage)}
            />
          )}
        </div>

        <div className="pt-3.5 px-0.5 flex flex-col flex-1 min-w-0">
          <h3 className="text-[15px] font-semibold leading-snug text-[#1D1D1F] line-clamp-2 group-hover:text-[#0071E3] transition-colors">
            {title}
          </h3>

          {(displayStoreName || hasRating) && (
            <div className="flex items-center gap-2 mt-1 min-w-0">
              {displayStoreName && (
                <span className="text-xs font-medium text-[#6E6E73] truncate">
                  {displayStoreName}
                </span>
              )}
              {hasRating && (
                <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#1D1D1F] tabular-nums shrink-0">
                  <HugeiconsIcon
                    icon={StarIcon}
                    size={12}
                    strokeWidth={1.6}
                    className="text-amber-500 fill-amber-500"
                  />
                  {avgRating!.toFixed(1)}
                </span>
              )}
            </div>
          )}

          <div className="mt-auto pt-2 flex items-center justify-between gap-2 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              {isFree ? (
                <span className="text-xs font-semibold text-[#0071E3] bg-[#0071E3]/[0.08] px-2.5 py-0.5 rounded-full">
                  Free
                </span>
              ) : isPwyw ? (
                price > 0 ? (
                  <span className="text-[15px] font-semibold text-[#1D1D1F] tabular-nums">
                    From ₹{price}
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-[#0071E3] bg-[#0071E3]/[0.08] px-2.5 py-0.5 rounded-full whitespace-nowrap">
                    Pay what you want
                  </span>
                )
              ) : (
                <span className="text-[15px] font-semibold text-[#1D1D1F] tabular-nums">
                  ₹{price}
                </span>
              )}

              {discountLabel && (
                <span className="text-[11px] font-semibold text-[#1D7A3A] bg-[#EAF6ED] px-2 py-0.5 rounded-full whitespace-nowrap">
                  {discountLabel}
                </span>
              )}
            </div>

            <HugeiconsIcon
              icon={ArrowRight01Icon}
              size={15}
              strokeWidth={1.8}
              className="text-[#86868B] group-hover:text-[#1D1D1F] group-hover:translate-x-0.5 transition-all shrink-0 opacity-0 group-hover:opacity-100"
            />
          </div>
        </div>
      </Link>
    </article>
  );
});

export default ProductCard;
