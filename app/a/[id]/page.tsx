import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import ImageCarousel from "@/components/Products/ImageCarousel";
import ProductDetails from "@/components/Products/ProductsDetails";
import ProductQrPopover from "@/components/Products/ProductQrPopover";
import ProductReviews from "@/components/Products/ProductReviews";
import ProductViewTracker from "@/components/Analytics/ProductViewTracker";
import { getCachedProductDetails } from "@/lib/products/server";

export const revalidate = 60;

function buildCanonicalProductUrl(id: string): string {
  const base = (
    process.env.NEXT_PUBLIC_APP_URL || "https://metricmart.in"
  ).replace(/\/+$/, "");
  return `${base}/a/${encodeURIComponent(id)}`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const product = await getCachedProductDetails(id);

  if (!product || !product.is_live || product.status === "draft") {
    return {
      title: "Product not found",
      description: "The requested product could not be found.",
    };
  }

  const description =
    product.description ||
    `Get ${product.title} with instant download on Metricmart.`;
  const image =
    product.image_urls.length > 0 ? product.image_urls[0] : undefined;

  return {
    title: product.title,
    description,
    alternates: {
      canonical: buildCanonicalProductUrl(product.id),
    },
    openGraph: {
      title: product.title,
      description,
      type: "website",
      locale: "en_IN",
      ...(image && {
        images: [{ url: image, width: 1200, height: 630, alt: product.title }],
      }),
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title: product.title,
      description,
      ...(image && { images: [image] }),
    },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const product = await getCachedProductDetails(id);

  if (!product || !product.is_live || product.status === "draft") {
    notFound();
  }

  const canonicalUrl = buildCanonicalProductUrl(product.id);
  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description:
      product.description ||
      `Download ${product.title} with instant access on Metricmart.`,
    ...(product.image_urls.length > 0 ? { image: product.image_urls } : {}),
    ...(product.category ? { category: product.category } : {}),
    url: canonicalUrl,
    brand: {
      "@type": "Brand",
      name: product.store_name || "Metricmart",
    },
    offers: {
      "@type": "Offer",
      url: canonicalUrl,
      priceCurrency: "INR",
      price: product.price,
      availability: "https://schema.org/InStock",
    },
    ...(product.avg_rating !== null &&
    product.avg_rating !== undefined &&
    product.review_count &&
    product.review_count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: product.avg_rating,
            reviewCount: product.review_count,
          },
        }
      : {}),
  };

  return (
    <main className="w-full px-4 sm:px-6 py-4 sm:py-6 flex flex-col items-center gap-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(productJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <ProductViewTracker
        productId={product.id}
        title={product.title}
        category={product.category}
        price={product.price}
        discount={product.discount}
      />

      {/* Clean Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="w-full max-w-5xl flex items-center gap-1.5 text-xs font-medium text-ink-secondary"
      >
        <Link
          href="/discover"
          className="hover:text-ink-primary transition-colors rounded-full px-1 py-0.5"
        >
          Discover
        </Link>
        {product.category && (
          <>
            <HugeiconsIcon
              icon={ArrowRight01Icon}
              size={13}
              strokeWidth={1.5}
              className="text-ink-muted shrink-0"
            />
            <Link
              href={`/discover?category=${encodeURIComponent(product.category)}`}
              className="hover:text-ink-primary transition-colors truncate rounded-full px-1 py-0.5"
            >
              {product.category}
            </Link>
          </>
        )}
      </nav>

      {/* Main 2-Column Product Showcase */}
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,440px)_minmax(0,1fr)] gap-8 lg:gap-12 w-full max-w-5xl items-start">
        <div className="flex flex-col gap-3 min-w-0">
          <ImageCarousel images={product.image_urls} />
          <div className="flex items-center justify-end">
            <ProductQrPopover
              title={product.title}
              canonicalUrl={canonicalUrl}
              triggerLabel="Share & QR"
              modalHeading="Share Product"
            />
          </div>
        </div>

        <div className="min-w-0 w-full">
          <ProductDetails
            title={product.title}
            description={product.description ?? undefined}
            price={`₹${product.price}`}
            discount={product.discount > 0 ? product.discount : undefined}
            pricingType={product.pricing_type}
            suggestedPrice={product.suggested_price}
            avgRating={product.avg_rating}
            reviewCount={product.review_count}
            storeName={product.store_name}
            storeHandle={product.store_handle}
            properties={product.properties ?? []}
            productId={product.id}
          />
        </div>
      </div>

      {/* Ratings & Reviews Section */}
      <ProductReviews productId={product.id} productTitle={product.title} />
    </main>
  );
}
