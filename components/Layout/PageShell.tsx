"use client";

import { usePathname } from "next/navigation";

/**
 * Allows `/` to render a true edge-to-edge hero that blends invisibly into the
 * sticky navbar, while every inner page keeps the centered max-w-7xl container.
 */
export default function PageShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isHome = pathname === "/";

  if (isHome) {
    return (
      <div className="w-full flex flex-col grow min-w-0">
        {children}
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto w-full flex flex-col grow min-w-0 pt-2 sm:pt-4">
      {children}
    </div>
  );
}
