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
  metadataBase: new URL("https://metricmart.in"),
  title: {
    default: "Digital Products Marketplace | Metricmart",
    template: "%s | Metricmart",
  },
  description:
    "Discover and download verified digital templates, online courses, study guides, UI kits, and creator toolkits with instant UPI checkout and automated delivery on Metricmart.",
  keywords: [
    "Metricmart",
    "digital products marketplace India",
    "buy digital templates",
    "sell digital downloads online",
    "creator storefront",
    "instant digital download",
    "online courses and study guides",
    "UPI digital checkout",
    "Instagram DM sales automation",
  ],
  applicationName: "Metricmart",
  category: "Digital Commerce",
  alternates: {
    canonical: "https://metricmart.in",
  },
  openGraph: {
    title: "Digital Products Marketplace | Metricmart",
    description:
      "Purchase templates, guides, and courses with instant delivery, or launch your own digital storefront with automated Instagram DM sales.",
    url: "https://metricmart.in",
    siteName: "Metricmart",
    images: [
      {
        url: "https://metricmart.in/LOGO_MAIN.png",
        width: 1200,
        height: 630,
        alt: "Metricmart digital products marketplace",
      },
    ],
    locale: "en_IN",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Digital Products Marketplace | Metricmart",
    description:
      "Purchase creator-made templates, guides, and courses with instant delivery, or sell directly from your storefront.",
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

  const organizationSchema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: "Metricmart",
        url: "https://metricmart.in",
        logo: "https://metricmart.in/LOGO_MAIN.png",
        parentOrganization: {
          "@type": "Organization",
          name: "WalferLab",
          url: "https://walferlab.com",
        },
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer support",
          email: "support@metricmart.in",
        },
      },
      {
        "@type": "WebSite",
        name: "Metricmart",
        url: "https://metricmart.in",
        potentialAction: {
          "@type": "SearchAction",
          target: "https://metricmart.in/search?q={search_term_string}",
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };

  return (
    <html lang="en" className={plusJakartaSans.variable}>
      <body className="w-full flex flex-col min-h-screen bg-surface text-ink-primary">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationSchema).replace(/</g, "\\u003c"),
          }}
        />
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
