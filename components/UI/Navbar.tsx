"use client";

import Link from "next/link";
import Image from "next/image";
import { Suspense, useEffect, useRef, useState } from "react";
import {
  Search01Icon,
  Cancel01Icon,
  DiscoverCircleIcon,
  AiSearch02Icon,
  MessageQuestionIcon,
  ReceiptDollarIcon,
  ArrowUpRight01Icon,
  Store01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import LogoMain from "@/public/LOGO_MAIN.png";
import { useSearchAutocomplete } from "@/lib/products/hooks";
import { getOptimizedImageUrl } from "@/lib/products/images";
import {
  trackButtonClick,
  trackSearch,
  trackSelectItem,
} from "@/lib/analytics";

function AutocompleteDropdown({
  query,
  onSelectItem,
  onViewAll,
}: {
  query: string;
  onSelectItem: () => void;
  onViewAll: () => void;
}) {
  const { data: suggestions = [], isFetching } = useSearchAutocomplete(query, 6);
  const trimmed = query.trim();

  if (trimmed.length < 2) return null;

  return (
    <div className="absolute left-0 right-0 top-full mt-2 bg-white/95 backdrop-blur-xl border border-black/[0.08] rounded-3xl shadow-[0_12px_40px_rgba(0,0,0,0.08)] overflow-hidden z-70 max-h-96 overflow-y-auto scrollbar-none">
      {isFetching && suggestions.length === 0 ? (
        <div className="px-4 py-3.5 text-xs text-ink-secondary">
          Searching...
        </div>
      ) : suggestions.length === 0 ? (
        <div className="px-4 py-3.5 text-xs text-ink-secondary">
          No matches for &ldquo;{trimmed}&rdquo;
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-black/[0.05]">
          {suggestions.map((item) => {
            const thumb = getOptimizedImageUrl(item.thumbnail_url, {
              width: 96,
              height: 96,
              quality: 70,
              resize: "cover",
            });
            const isFree = Number(item.price) <= 0;
            return (
              <Link
                key={item.id}
                href={`/a/${item.id}`}
                onClick={() => {
                  trackSelectItem({
                    listId: "navbar_autocomplete",
                    listName: "Navbar Autocomplete",
                    item: {
                      item_id: item.id,
                      item_name: item.title,
                      item_category: item.category ?? undefined,
                      price: item.price,
                    },
                  });
                  onSelectItem();
                }}
                className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-secondary transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-surface-secondary overflow-hidden shrink-0 flex items-center justify-center">
                  {thumb ? (
                    <Image
                      src={thumb}
                      alt={item.title}
                      width={40}
                      height={40}
                      unoptimized
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <HugeiconsIcon
                      icon={AiSearch02Icon}
                      size={16}
                      strokeWidth={1.5}
                      className="text-ink-muted"
                    />
                  )}
                </div>

                <div className="flex flex-col min-w-0 flex-1">
                  <span className="text-sm font-medium text-ink-primary truncate">
                    {item.title}
                  </span>
                  {item.category && (
                    <span className="text-xs text-ink-secondary truncate">
                      {item.category}
                    </span>
                  )}
                </div>

                <span
                  className={`text-xs font-semibold tabular-nums shrink-0 ${
                    isFree ? "text-apple-green" : "text-ink-primary"
                  }`}
                >
                  {isFree ? "Free" : `₹${item.price}`}
                </span>
              </Link>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={onViewAll}
        className="w-full px-4 py-3 text-left text-xs font-medium text-apple-blue bg-surface-secondary/70 hover:bg-surface-secondary border-t border-black/[0.06] transition-colors cursor-pointer"
      >
        See all results for &ldquo;{trimmed}&rdquo;
      </button>
    </div>
  );
}

function UrlQueryReader({ onSync }: { onSync: (q: string) => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlQ = pathname === "/search" ? searchParams.get("q") || "" : "";

  useEffect(() => {
    if (pathname === "/search") {
      onSync(urlQ);
    }
  }, [pathname, urlQ, onSync]);

  return null;
}

const Navbar = () => {
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const desktopSearchRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const isHomeTop = pathname === "/" && !isScrolled;

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        desktopSearchRef.current &&
        !desktopSearchRef.current.contains(event.target as Node)
      ) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const navigateToSearch = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    trackSearch({ searchTerm: trimmed });
    setIsDropdownOpen(false);
    setIsMobileSearchOpen(false);
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigateToSearch(searchQuery);
  };

  return (
    <>
      <Suspense fallback={null}>
        <UrlQueryReader onSync={setSearchQuery} />
      </Suspense>

      <header
        className={`sticky top-0 z-50 h-16 w-full transition-[background-color,border-color,backdrop-filter] duration-300 ${
          isHomeTop
            ? "bg-transparent border-b border-transparent"
            : "bg-white/85 backdrop-blur-xl border-b border-black/[0.06]"
        }`}
      >
        {isMobileSearchOpen ? (
          <div className="max-w-7xl mx-auto h-full px-3 flex items-center gap-2 min-w-0">
            <form
              onSubmit={handleSearchSubmit}
              className="flex-1 min-w-0 flex items-center h-10 bg-surface-secondary border border-black/10 focus-within:bg-white focus-within:border-[#0071E3] outline-none ring-0 shadow-none rounded-full px-3.5 relative transition-colors"
            >
              <HugeiconsIcon
                icon={Search01Icon}
                size={17}
                strokeWidth={1.7}
                className="text-[#86868B] shrink-0"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsDropdownOpen(true);
                }}
                placeholder="Search templates, courses, guides"
                autoFocus
                className="w-full min-w-0 px-2.5 bg-transparent border-0 outline-none ring-0 shadow-none text-sm text-ink-primary placeholder:text-ink-muted"
              />
              {isDropdownOpen && (
                <AutocompleteDropdown
                  query={searchQuery}
                  onSelectItem={() => {
                    setIsDropdownOpen(false);
                    setIsMobileSearchOpen(false);
                  }}
                  onViewAll={() => navigateToSearch(searchQuery)}
                />
              )}
            </form>

            <button
              type="button"
              onClick={() => {
                setIsMobileSearchOpen(false);
                setIsDropdownOpen(false);
              }}
              className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-surface-secondary text-ink-primary shrink-0 cursor-pointer transition-colors"
              aria-label="Close search"
            >
              <HugeiconsIcon icon={Cancel01Icon} size={20} strokeWidth={1.5} />
            </button>
          </div>
        ) : (
          <div className="max-w-7xl mx-auto h-full px-3.5 sm:px-6 flex items-center justify-between gap-2 sm:gap-5 min-w-0">
            <Link
              href="/"
              className="flex items-center shrink-0 rounded-full py-1"
              aria-label="Metricmart home"
            >
              <Image
                src={LogoMain}
                alt="Metricmart"
                width={220}
                height={46}
                className="object-contain h-8 sm:h-9 w-auto"
                priority
              />
            </Link>

            <div
              ref={desktopSearchRef}
              className="hidden md:flex flex-1 max-w-md lg:max-w-lg relative items-center min-w-0"
            >
              <form
                onSubmit={handleSearchSubmit}
                className="w-full relative flex items-center"
              >
                <HugeiconsIcon
                  icon={Search01Icon}
                  size={17}
                  strokeWidth={1.7}
                  className="absolute left-4 z-10 text-[#86868B] pointer-events-none"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setIsDropdownOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setIsDropdownOpen(true);
                  }}
                  placeholder="Search templates, courses, or guides"
                  className={`w-full h-10 pl-11 pr-4 border rounded-full outline-none ring-0 shadow-none focus:bg-white focus:border-[#0071E3] text-sm font-medium text-ink-primary placeholder:text-[#86868B] transition-colors ${
                    isHomeTop
                      ? "bg-[#F5F5F7] border-black/10"
                      : "bg-surface-secondary border-black/10"
                  }`}
                />
              </form>

              {isDropdownOpen && (
                <AutocompleteDropdown
                  query={searchQuery}
                  onSelectItem={() => setIsDropdownOpen(false)}
                  onViewAll={() => navigateToSearch(searchQuery)}
                />
              )}
            </div>

            <nav
              aria-label="Main navigation"
              className="flex items-center gap-1.5 sm:gap-1.5 shrink-0"
            >
              <button
                type="button"
                className="md:hidden w-11 h-11 inline-flex items-center justify-center rounded-full hover:bg-surface-secondary text-[#1D1D1F] cursor-pointer shrink-0 transition-colors"
                onClick={() => setIsMobileSearchOpen(true)}
                aria-label="Open search"
              >
                <HugeiconsIcon icon={Search01Icon} size={22} strokeWidth={1.75} />
              </button>

              <Link
                href="/discover"
                onClick={() =>
                  trackButtonClick({
                    label: "nav_discover",
                    location: "navbar",
                    destination: "/discover",
                  })
                }
                className="h-11 w-11 md:h-9 md:w-auto md:px-3 inline-flex items-center justify-center rounded-full text-sm font-medium text-[#424245] hover:text-[#1D1D1F] transition-colors shrink-0"
                aria-label="Discover products"
                title="Discover"
              >
                <HugeiconsIcon
                  icon={DiscoverCircleIcon}
                  size={22}
                  strokeWidth={1.75}
                  className="md:hidden text-[#1D1D1F]"
                />
                <span className="hidden md:inline">Discover</span>
              </Link>

              <Link
                href="/orders"
                onClick={() =>
                  trackButtonClick({
                    label: "nav_orders",
                    location: "navbar",
                    destination: "/orders",
                  })
                }
                className="hidden md:inline-flex h-9 px-3 items-center justify-center rounded-full text-sm font-medium text-[#424245] hover:text-[#1D1D1F] transition-colors shrink-0"
                aria-label="Orders"
                title="Orders"
              >
                <span>Orders</span>
              </Link>

              <Link
                href="/help"
                onClick={() =>
                  trackButtonClick({
                    label: "nav_help",
                    location: "navbar",
                    destination: "/help",
                  })
                }
                className="hidden md:inline-flex h-9 px-3 items-center justify-center rounded-full text-sm font-medium text-[#424245] hover:text-[#1D1D1F] transition-colors shrink-0"
                aria-label="Help"
                title="Help"
              >
                <span>Help</span>
              </Link>

              <a
                href="https://sellers.metricmart.in/"
                onClick={() =>
                  trackButtonClick({
                    label: "nav_start_selling",
                    location: "navbar",
                    destination: "https://sellers.metricmart.in/",
                  })
                }
                aria-label="Start Selling on Metricmart"
                title="Start Selling"
                className="inline-flex items-center justify-center gap-1.5 h-11 w-11 sm:h-9 sm:w-auto sm:px-4 rounded-full bg-ink-primary hover:bg-[#333336] text-white text-sm font-semibold transition-colors shrink-0 ml-0.5 sm:ml-1"
              >
                <HugeiconsIcon
                  icon={Store01Icon}
                  size={20}
                  strokeWidth={1.75}
                  className="sm:hidden"
                />
                <span className="hidden sm:inline whitespace-nowrap">
                  Start Selling
                </span>
                <HugeiconsIcon
                  icon={ArrowUpRight01Icon}
                  size={15}
                  strokeWidth={1.7}
                  className="hidden sm:inline"
                />
              </a>
            </nav>
          </div>
        )}
      </header>

      {/* Mobile-only floating quick-access stack: Orders (dark, above) + Help (light, below) */}
      <div
        aria-label="Quick actions"
        className="md:hidden fixed right-4 bottom-5 z-40 flex flex-col items-end gap-3"
      >
        <Link
          href="/orders"
          onClick={() =>
            trackButtonClick({
              label: "fab_orders",
              location: "mobile_fab",
              destination: "/orders",
            })
          }
          aria-label="Orders"
          title="Orders"
          className="w-[52px] h-[52px] rounded-full bg-[#1D1D1F] hover:bg-[#333336] active:scale-95 text-white shadow-[0_8px_24px_rgba(0,0,0,0.22)] inline-flex items-center justify-center transition-transform"
        >
          <HugeiconsIcon
            icon={ReceiptDollarIcon}
            size={23}
            strokeWidth={1.85}
          />
        </Link>

        <Link
          href="/help"
          onClick={() =>
            trackButtonClick({
              label: "fab_help",
              location: "mobile_fab",
              destination: "/help",
            })
          }
          aria-label="Help and Support"
          title="Help"
          className="w-[52px] h-[52px] rounded-full bg-white hover:bg-[#F5F5F7] active:scale-95 text-[#1D1D1F] border border-black/[0.12] shadow-[0_8px_24px_rgba(0,0,0,0.12)] inline-flex items-center justify-center transition-transform"
        >
          <HugeiconsIcon
            icon={MessageQuestionIcon}
            size={23}
            strokeWidth={1.85}
          />
        </Link>
      </div>
    </>
  );
};

export default Navbar;
