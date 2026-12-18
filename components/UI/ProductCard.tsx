"use client";

import { memo, useCallback, useMemo, useState } from "react";
import { Sad02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Image from "next/image";
import Link from "next/link";
import { getOptimizedImageUrl } from "@/lib/products/images";
import { trackSelectItem } from "@/lib/analytics";

export interface ProductCardProps {
  id: string;
  title: string;
  image?: string | null;
  price: number;
  discount?: number | string | null;
  category?: string | null;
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
  category,
  priority = false,
  listId,
  listName,
  index,
}: ProductCardProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const optimizedImage = useMemo(
    () =>
      getOptimizedImageUrl(image, {
        width: 400,
        height: 400,
        quality: 75,
        resize: "cover",
      }),
    [image]
  );

  const imgError = Boolean(optimizedImage && failedUrl === optimizedImage);

  const discountLabel = useMemo(() => {
    if (discount === null || discount === undefined) return null;
    if (typeof discount === "number") {
      return discount > 0 ? `${discount}%` : null;
    }
    const trimmed = String(discount).trim();
    return trimmed && trimmed !== "0" && trimmed !== "0%" ? trimmed : null;
  }, [discount]);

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

  return (
    <Link href={`/a/${id}`} onClick={handleSelect} className="group block">
      <div className="flex flex-col cursor-pointer">
        <div className="relative w-full border border-gray-200 rounded-xl overflow-hidden aspect-square flex items-center justify-center bg-gray-100">
          {imgError || !optimizedImage ? (
            <div className="font-general font-medium text-xs text-gray-400 flex flex-col items-center gap-1 shrink-0 px-2 text-center">
              <HugeiconsIcon icon={Sad02Icon} size={20} />
              <span>IMAGE NOT FOUND</span>
            </div>
          ) : (
            <Image
              src={optimizedImage}
              alt={title}
              width={400}
              height={400}
              unoptimized
              priority={priority}
              loading={priority ? "eager" : "lazy"}
              decoding="async"
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
              className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03]"
              onError={() => setFailedUrl(optimizedImage)}
            />
          )}
        </div>

        <p className="text-xs sm:text-[13px] font-general tracking-tight font-medium text-black leading-snug line-clamp-2 sm:line-clamp-1 pt-1.5">
          {title}
        </p>

        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 min-w-0">
          <span className="text-sm sm:text-base font-general font-semibold text-black/85 tracking-wide">
            ₹{price}
          </span>

          {discountLabel && (
            <span className="text-[11px] font-general font-medium bg-emerald-100 px-2 py-0.5 rounded-full text-emerald-700 whitespace-nowrap">
              {discountLabel} OFF
            </span>
          )}
        </p>
      </div>
    </Link>
  );
});

export default ProductCard;
