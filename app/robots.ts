import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/orders/", "/admin/"],
      },
    ],
    sitemap: "https://metricmart.in/sitemap.xml",
    host: "https://metricmart.in",
  };
}
