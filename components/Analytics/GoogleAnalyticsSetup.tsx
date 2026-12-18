"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  IS_GA_ENABLED,
  getSavedConsentChoice,
  isExcludedAnalyticsPath,
  persistConsentChoice,
  setGaUserIdentity,
  trackButtonClick,
} from "@/lib/analytics";

export default function GoogleAnalyticsSetup() {
  const pathname = usePathname();
  const excluded = isExcludedAnalyticsPath(pathname);
  const [showBanner, setShowBanner] = useState(false);

  useEffect(() => {
    if (!IS_GA_ENABLED || excluded) return;

    setGaUserIdentity(null, "buyer");

    const saved = getSavedConsentChoice();
    if (!saved) {
      const timer = window.setTimeout(() => setShowBanner(true), 250);
      return () => window.clearTimeout(timer);
    }
  }, [excluded]);

  if (!IS_GA_ENABLED || excluded || !showBanner) {
    return null;
  }

  return (
    <aside
      role="dialog"
      aria-live="polite"
      aria-label="Analytics cookie consent"
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-sm z-80 rounded-2xl border border-white/15 bg-neutral-950/90 backdrop-blur-xl text-white shadow-2xl px-4 py-3.5 font-general"
    >
      <p className="text-xs font-medium text-neutral-200 leading-relaxed">
        Metricmart uses privacy-friendly cookies to understand product discovery
        and keep analytics accurate across our storefront and seller hub. No
        personal data is shared.
      </p>
      <div className="mt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            persistConsentChoice("denied");
            setShowBanner(false);
          }}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold text-neutral-300 border border-white/15 hover:bg-white/10 transition-colors cursor-pointer"
        >
          Decline
        </button>
        <button
          type="button"
          onClick={() => {
            persistConsentChoice("granted");
            trackButtonClick({
              label: "cookie_consent_accept",
              location: "consent_banner",
            });
            setShowBanner(false);
          }}
          className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white text-neutral-950 hover:bg-neutral-200 transition-colors cursor-pointer"
        >
          Accept
        </button>
      </div>
    </aside>
  );
}
