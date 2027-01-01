import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  CheckmarkBadge01Icon,
  FlashIcon,
  Layers01Icon,
  StarIcon,
} from "@hugeicons/core-free-icons";
import ProductCard from "@/components/UI/ProductCard";
import ProductQrPopover from "@/components/Products/ProductQrPopover";
import { getPublicStorefrontByHandle } from "@/lib/storefronts/server";

export const revalidate = 60;

function getStorefrontBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://metricmart.in").replace(
    /\/+$/,
    ""
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>;
}): Promise<Metadata> {
  const { handle } = await params;
  const result = await getPublicStorefrontByHandle(handle);

  if (!result) {
    return {
      title: "Store not found",
      description: "The requested creator store could not be found.",
    };
  }

  const { store } = result;
  const displayName = store.full_name.replace(/^@+/, "");
  const url = `${getStorefrontBaseUrl()}/@${store.store_handle}`;
  const description =
    store.bio || `Browse digital products from ${displayName} on Metricmart.`;

  return {
    title: displayName,
    description,
    alternates: { canonical: url },
    openGraph: {
      title: displayName,
      description,
      url,
      type: "profile",
    },
  };
}

export default async function StorefrontPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const result = await getPublicStorefrontByHandle(handle);

  if (!result) {
    notFound();
  }

  const { store, products } = result;
  const displayName = store.full_name.replace(/^@+/, "");
  const storefrontUrl = `${getStorefrontBaseUrl()}/@${store.store_handle}`;

  return (
    <main className="w-full px-4 sm:px-6 py-6 sm:py-10 flex flex-col">
      {/* Crisp editorial Apple-style Store Header directly on canvas */}
      <header className="border-b border-black/[0.08] pb-10 mb-10 flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex flex-col gap-2 min-w-0">
            <span className="text-sm font-medium text-ink-secondary">
              @{store.store_handle}
            </span>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] text-ink-primary leading-[1.08] break-words min-w-0">
              {displayName}
            </h1>
          </div>

          <div className="shrink-0 sm:pt-2">
            <ProductQrPopover
              title={displayName}
              canonicalUrl={storefrontUrl}
              triggerLabel="Share Store"
              modalHeading="Share Store"
              triggerClassName="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] text-ink-primary text-sm font-medium transition-colors cursor-pointer"
            />
          </div>
        </div>

        {store.bio && (
          <p className="text-base text-ink-body leading-relaxed max-w-2xl">
            {store.bio}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 text-sm text-ink-secondary pt-1">
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <HugeiconsIcon
              icon={Layers01Icon}
              size={16}
              strokeWidth={1.5}
              className="text-ink-muted"
            />
            {products.length} {products.length === 1 ? "product" : "products"}
          </span>

          {store.avg_rating !== null && store.review_count > 0 && (
            <span className="inline-flex items-center gap-1.5 tabular-nums text-ink-primary font-medium">
              <HugeiconsIcon
                icon={StarIcon}
                size={15}
                strokeWidth={1.5}
                className="text-amber-500 fill-amber-500"
              />
              {store.avg_rating.toFixed(1)} ({store.review_count})
            </span>
          )}

          <span className="inline-flex items-center gap-1.5">
            <HugeiconsIcon
              icon={FlashIcon}
              size={16}
              strokeWidth={1.5}
              className="text-ink-muted"
            />
            Instant Digital Delivery
          </span>

          <span className="inline-flex items-center gap-1.5 text-ink-primary font-medium">
            <HugeiconsIcon
              icon={CheckmarkBadge01Icon}
              size={16}
              strokeWidth={1.5}
              className="text-apple-blue"
            />
            Verified Store
          </span>
        </div>
      </header>

      <section aria-label="Products" className="flex flex-col gap-5">
        <h2 className="text-xl font-bold tracking-[-0.02em] text-ink-primary">
          Products
        </h2>

        {products.length === 0 ? (
          <div className="py-16 text-center flex flex-col items-center gap-3">
            <p className="text-base font-semibold text-ink-primary">
              No products published yet
            </p>
            <p className="text-sm text-ink-secondary max-w-sm">
              Check back soon for new releases from {displayName}.
            </p>
            <Link
              href="/discover"
              className="mt-2 h-10 px-6 rounded-full bg-apple-blue hover:bg-apple-blue-hover text-white text-sm font-medium inline-flex items-center transition-colors"
            >
              Explore products
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5 w-full">
            {products.map((product, index) => (
              <ProductCard
                key={product.id}
                id={product.id}
                title={product.title}
                price={product.price}
                discount={product.discount}
                pricingType={product.pricing_type}
                suggestedPrice={product.suggested_price}
                avgRating={product.avg_rating}
                reviewCount={product.review_count}
                category={product.category}
                image={product.thumbnail_url}
                storeName={displayName}
                storeHandle={store.store_handle}
                listId={`store_${store.store_handle}`}
                listName={displayName}
                index={index}
                priority={index < 5}
              />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
