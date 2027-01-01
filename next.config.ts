import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "vhdztucelmbajtxgsfgw.supabase.co",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/**",
      },
    ],
  },
  async rewrites() {
    return [
      {
        source: "/@:handle",
        destination: "/store/:handle",
      },
      {
        source: "/blogs",
        destination: "https://metricmart-blogs.vercel.app/blogs",
      },
      {
        source: "/blogs/:path*",
        destination: "https://metricmart-blogs.vercel.app/blogs/:path*",
      },
    ];
  },
};

export default nextConfig;
