import Image from "next/image";
import LogoMain from "@/public/LOGO_MAIN.png";

export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full min-h-[68svh] bg-white flex flex-col items-center justify-center gap-6 px-4 select-none"
    >
      <Image
        src={LogoMain}
        alt="Metricmart"
        width={220}
        height={46}
        priority
        className="h-8 sm:h-10 w-auto object-contain"
      />

      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        aria-hidden="true"
        className="mm-spinner text-[#0071E3]"
      >
        <circle
          cx="14"
          cy="14"
          r="11"
          stroke="rgba(0, 0, 0, 0.1)"
          strokeWidth="2.5"
        />
        <path
          d="M14 3a11 11 0 0 1 11 11"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>

      <span className="sr-only">Loading Metricmart</span>
    </div>
  );
}
