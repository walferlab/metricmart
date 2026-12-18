import ImageCarousel from "@/components/Products/ImageCarousel";
import ProductDetails from "@/components/Products/ProductsDetails";
import ProductQrCard from "@/components/Products/ProductQrCard";
import ProductViewTracker from "@/components/Analytics/ProductViewTracker";
import { getCachedProductDetails } from "@/lib/products/server";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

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

  if (!product || !product.is_live) {
    return {
      title: "Product Not Found | Metricmart",
      description: "The requested product could not be found.",
    };
  }

  const title = `${product.title} | Metricmart`;
  const description =
    product.description ||
    `Get ${product.title} now at a discount on Metricmart.`;
  const image =
    product.image_urls.length > 0 ? product.image_urls[0] : undefined;

  return {
    title,
    description,
    alternates: {
      canonical: buildCanonicalProductUrl(product.id),
    },
    openGraph: {
      title,
      description,
      type: "website",
      locale: "en_IN",
      ...(image && {
        images: [{ url: image, width: 1200, height: 630, alt: product.title }],
      }),
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title,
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

  if (!product || !product.is_live) {
    notFound();
  }

  const canonicalUrl = buildCanonicalProductUrl(product.id);

  return (
    <main className="flex flex-col items-center p-4 sm:p-6">
      <ProductViewTracker
        productId={product.id}
        title={product.title}
        category={product.category}
        price={product.price}
        discount={product.discount}
      />
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,384px)_minmax(0,1fr)] gap-6 md:gap-10 max-w-4xl w-full items-start">
        <div className="order-1 md:col-start-1 md:row-start-1 w-full">
          <ImageCarousel images={product.image_urls} />
        </div>

        <div className="order-2 md:col-start-2 md:row-start-1 md:row-span-2 w-full flex justify-center md:justify-start">
          <ProductDetails
            title={product.title}
            description={product.description ?? undefined}
            price={`₹${product.price}`}
            discount={product.discount > 0 ? product.discount : undefined}
            properties={product.properties ?? []}
            productId={product.id}
          />
        </div>

        {/* Single QR component: bottom of page on mobile (order-3), below gallery on desktop */}
        <div className="order-3 md:col-start-1 md:row-start-2 w-full">
          <ProductQrCard
            productTitle={product.title}
            canonicalUrl={canonicalUrl}
          />
        </div>
      </div>
    </main>
  );
}
