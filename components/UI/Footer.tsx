"use client";

import Image from "next/image";
import Link from "next/link";
import Logo from "@/public/LOGO_MAIN.png";
import PaymentBadges from "@/components/UI/PaymentBadges";

const Footer = () => {
  return (
    <footer className="w-full bg-[#F5F5F7] border-t border-black/[0.06] mt-16 overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-12 pb-32 md:pb-10 flex flex-col gap-10">
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)] gap-10 items-start">
          <div className="flex flex-col gap-3 max-w-sm">
            <div className="flex items-center gap-2.5">
              <Link href="/" aria-label="Metricmart home" className="py-0.5">
                <Image
                  src={Logo}
                  alt="Metricmart"
                  width={190}
                  height={39}
                  className="object-contain h-6 sm:h-7 w-auto"
                />
              </Link>
              <span className="text-xs font-medium text-ink-secondary">
                by{" "}
                <a
                  href="https://walferlab.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#0071E3] hover:text-[#005BB5] transition-colors"
                >
                  WalferLab
                </a>
              </span>
            </div>
            <p className="text-sm font-medium text-ink-secondary leading-relaxed">
              Instant digital downloads for creators and learners.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-8 text-sm">
            <div className="flex flex-col gap-3">
              <h3 className="text-xs font-bold text-ink-primary">
                Marketplace
              </h3>
              <ul className="flex flex-col gap-2 text-ink-secondary text-xs font-medium">
                <li>
                  <Link href="/discover" className="hover:text-ink-primary transition-colors">
                    Discover
                  </Link>
                </li>
                <li>
                  <Link href="/orders" className="hover:text-ink-primary transition-colors">
                    Orders
                  </Link>
                </li>
                <li>
                  <a
                    href="https://sellers.metricmart.in/"
                    className="hover:text-ink-primary transition-colors"
                  >
                    Start Selling
                  </a>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-3">
              <h3 className="text-xs font-bold text-ink-primary">
                Support
              </h3>
              <ul className="flex flex-col gap-2 text-ink-secondary text-xs font-medium">
                <li>
                  <Link href="/help" className="hover:text-ink-primary transition-colors">
                    Help Center
                  </Link>
                </li>
                <li>
                  <a
                    href="mailto:support@metricmart.in"
                    className="hover:text-ink-primary transition-colors"
                  >
                    Contact
                  </a>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-3">
              <h3 className="text-xs font-bold text-ink-primary">
                Legal
              </h3>
              <ul className="flex flex-col gap-2 text-ink-secondary text-xs font-medium">
                <li>
                  <a
                    href="https://sellers.metricmart.in/privacy"
                    className="hover:text-ink-primary transition-colors"
                  >
                    Privacy Policy
                  </a>
                </li>
                <li>
                  <a
                    href="https://sellers.metricmart.in/terms"
                    className="hover:text-ink-primary transition-colors"
                  >
                    Terms
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="border-t border-black/[0.08] pt-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-xs font-medium text-ink-secondary text-center sm:text-left">
            © 2027 Metricmart. All rights reserved.
          </p>

          <PaymentBadges variant="full" />
        </div>
      </div>
    </footer>
  );
};

export default Footer;
