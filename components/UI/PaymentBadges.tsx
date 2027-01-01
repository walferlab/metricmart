"use client";

const FOOTER_LOGOS = [
  { src: "/payments/upi.svg", alt: "UPI", className: "h-3.5 sm:h-4 w-auto" },
  { src: "/payments/gpay.svg", alt: "Google Pay", className: "h-3.5 sm:h-4 w-auto" },
  { src: "/payments/phonepe.svg", alt: "PhonePe", className: "h-3.5 sm:h-4 w-auto" },
  { src: "/payments/paytm.svg", alt: "Paytm", className: "h-[11px] sm:h-3 w-auto" },
  // Visa Simple Icons SVG has a 24x24 square viewBox where the wordmark spans ~33% height
  { src: "/payments/visa.svg", alt: "Visa", className: "h-7 sm:h-8 w-auto" },
  { src: "/payments/mastercard.svg", alt: "Mastercard", className: "h-3.5 sm:h-4 w-auto" },
  { src: "/payments/rupay.svg", alt: "RuPay", className: "h-[11px] sm:h-3 w-auto" },
];

export default function PaymentBadges({
  variant = "full",
}: {
  variant?: "full" | "compact";
}) {
  const logos =
    variant === "compact"
      ? [FOOTER_LOGOS[0], FOOTER_LOGOS[1], FOOTER_LOGOS[4], FOOTER_LOGOS[5]]
      : FOOTER_LOGOS;

  return (
    <div
      className={
        variant === "compact"
          ? "flex flex-wrap items-center gap-3"
          : "flex flex-wrap items-center justify-center sm:justify-end gap-3.5 sm:gap-4"
      }
      aria-label="Accepted payment methods"
    >
      {logos.map((logo) => (
        // Native img ensures crisp vector scaling for local static SVGs
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={logo.src}
          src={logo.src}
          alt={logo.alt}
          loading="lazy"
          decoding="async"
          className={`${logo.className} object-contain shrink-0`}
        />
      ))}
    </div>
  );
}
