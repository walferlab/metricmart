import "./globals.css";
import { Metadata } from "next";
import Script from "next/script";
import { GoogleAnalytics } from "@next/third-parties/google";
import { Analytics } from "@vercel/analytics/next";
import { Plus_Jakarta_Sans } from "next/font/google";
import Navbar from "@/components/UI/Navbar";
import PageShell from "@/components/Layout/PageShell";
import Footer from "@/components/UI/Footer";
import QueryProvider from "@/components/Providers/QueryProvider";
import GoogleAnalyticsSetup from "@/components/Analytics/GoogleAnalyticsSetup";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Metricmart — Digital products marketplace",
    template: "%s | Metricmart",
  },
  description:
    "Discover and download curated templates, courses, guides, and creator packs with instant delivery.",
  keywords: [
    "digital products marketplace",
    "buy templates online",
    "sell digital downloads",
    "creator store",
    "instant digital download",
  ],
  alternates: {
    canonical: "https://metricmart.in",
  },
  openGraph: {
    title: "Metricmart — Digital products marketplace",
    description:
      "Discover and download curated templates, courses, guides, and creator packs with instant delivery.",
    url: "https://metricmart.in",
    siteName: "Metricmart",
    images: [
      {
        url: "https://metricmart.in/LOGO_MAIN.png",
        width: 1200,
        height: 630,
        alt: "Metricmart marketplace",
      },
    ],
    locale: "en_IN",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Metricmart — Digital products marketplace",
    description:
      "Discover and download curated templates, courses, guides, and creator packs with instant delivery.",
    images: ["https://metricmart.in/LOGO_MAIN.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const gaMeasurementId =
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || "";
  const isGaDebug = process.env.NEXT_PUBLIC_GA_DEBUG === "true";
  const isGaEnabled =
    Boolean(gaMeasurementId) &&
    (process.env.NODE_ENV === "production" || isGaDebug);

  const consentInitScript = `
    (function() {
      var path = (window.location && window.location.pathname) || '/';
      if (path.indexOf('/admin') === 0 || path.indexOf('/api') === 0) return;
      window.dataLayer = window.dataLayer || [];
      function gtag(){window.dataLayer.push(arguments);}
      window.gtag = window.gtag || gtag;
      var saved = null;
      try {
        var m = document.cookie.match(/(?:^|; )mm_ga_consent=([^;]*)/);
        if (m) saved = decodeURIComponent(m[1]);
        if (!saved) saved = window.localStorage.getItem('mm_ga_consent');
      } catch (e) {}
      var analyticsState = saved === 'granted' ? 'granted' : 'denied';
      gtag('consent', 'default', {
        analytics_storage: analyticsState,
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
        wait_for_update: 500
      });
      var host = window.location.hostname || '';
      var isProdHost = host === 'metricmart.in' || host.endsWith('.metricmart.in');
      gtag('set', 'linker', {
        domains: ['metricmart.in', 'www.metricmart.in', 'sellers.metricmart.in']
      });
      gtag('set', {
        cookie_domain: isProdHost ? '.metricmart.in' : 'auto',
        cookie_flags: window.location.protocol === 'https:' ? 'SameSite=Lax;Secure' : 'SameSite=Lax'
      });
    })();
  `;

  return (
    <html lang="en" className={plusJakartaSans.variable}>
      <body className="w-full flex flex-col min-h-screen bg-surface text-ink-primary">
        {isGaEnabled && (
          <>
            <Script id="mm-ga-consent-init" strategy="beforeInteractive">
              {consentInitScript}
            </Script>
            <GoogleAnalytics gaId={gaMeasurementId} debugMode={isGaDebug} />
          </>
        )}
        <QueryProvider>
          <Navbar />
          <PageShell>{children}</PageShell>
          <Footer />
          <GoogleAnalyticsSetup />
        </QueryProvider>
        <Analytics />
      </body>
    </html>
  );
}
