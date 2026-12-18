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
    <div className="absolute left-0 right-0 top-full mt-2 bg-white border border-gray-200 rounded-2xl shadow-xl overflow-hidden z-70 max-h-96 overflow-y-auto scrollbar-none">
      {isFetching && suggestions.length === 0 ? (
        <div className="px-4 py-3 text-xs font-general text-gray-500">
          Searching...
        </div>
      ) : suggestions.length === 0 ? (
        <div className="px-4 py-3 text-xs font-general text-gray-500">
          No instant matches for &ldquo;{trimmed}&rdquo;
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-gray-100">
          {suggestions.map((item) => {
            const thumb = getOptimizedImageUrl(item.thumbnail_url, {
              width: 96,
              height: 96,
              quality: 70,
              resize: "cover",
            });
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
                className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-gray-50 transition-colors"
              >
                <div className="w-10 h-10 rounded-lg bg-gray-100 border border-gray-200 overflow-hidden shrink-0 flex items-center justify-center">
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
                      className="text-gray-400"
                    />
                  )}
                </div>

                <div className="flex flex-col min-w-0 flex-1">
                  <span className="text-sm font-general font-medium text-gray-900 truncate">
                    {item.title}
                  </span>
                  {item.category && (
                    <span className="text-[11px] font-general text-gray-500 truncate">
                      {item.category}
                    </span>
                  )}
                </div>

                <span className="text-xs font-general font-semibold text-gray-900 shrink-0">
                  ₹{item.price}
                </span>
              </Link>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={onViewAll}
        className="w-full px-4 py-2.5 text-left text-xs font-general font-semibold text-blue-600 bg-gray-50 hover:bg-gray-100 border-t border-gray-100 transition-colors cursor-pointer"
      >
        Search all results for &ldquo;{trimmed}&rdquo;
      </button>
    </div>
  );
}

function UrlQueryReader({
  onSync,
}: {
  onSync: (q: string) => void;
}) {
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
  const desktopSearchRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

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

      {isMobileSearchOpen ? (
        <div className="fixed top-0 left-0 w-full h-fit flex flex-col py-3 px-2.5 border-b border-black/80 bg-white z-60">
          <div className="flex flex-row justify-between items-center gap-2 relative min-w-0">
            <form
              onSubmit={handleSearchSubmit}
              className="flex-1 min-w-0 flex items-center bg-gray-200 rounded-full px-3 relative"
            >
              <div className="text-gray-500 shrink-0">
                <HugeiconsIcon icon={AiSearch02Icon} size={20} />
              </div>

              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsDropdownOpen(true);
                }}
                placeholder="Search templates, courses..."
                autoFocus
                className="w-full min-w-0 px-2.5 py-2 bg-transparent outline-none text-sm text-black font-general font-medium"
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
              className="p-1.5 text-black shrink-0 cursor-pointer"
              aria-label="Close search"
            >
              <HugeiconsIcon icon={Cancel01Icon} size={22} />
            </button>
          </div>
        </div>
      ) : (
        <div className="fixed top-0 left-0 w-full h-fit flex flex-row justify-between sm:justify-around items-center px-3 py-2.5 border-b-2 border-gray-200 bg-white z-60 gap-2">
          <Link href="/" className="flex items-center shrink-0 relative pr-2">
            <Image
              src={LogoMain}
              alt="Metricmart Logo"
              width={190}
              height={48}
              className="object-contain w-[136px] sm:w-[190px] h-auto"
              priority
            />
            <span className="absolute -right-1 bottom-0.5 sm:bottom-1 text-blue-500 font-semibold font-cabinet text-xs sm:text-sm">
              .in
            </span>
          </Link>

          <div
            ref={desktopSearchRef}
            className="hidden md:flex flex-1 max-w-2xl mx-6 relative items-center min-w-0"
          >
            <form
              onSubmit={handleSearchSubmit}
              className="w-full relative flex items-center"
            >
              <div className="absolute left-3 text-gray-500 pointer-events-none">
                <HugeiconsIcon icon={AiSearch02Icon} size={18} />
              </div>
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setIsDropdownOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsDropdownOpen(true);
                }}
                placeholder="Search for templates, courses, or guides..."
                className="w-full pl-10 pr-4 py-2 bg-gray-200 rounded-full outline-none text-black font-general font-medium"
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

          <div className="flex flex-row gap-1.5 sm:gap-3 items-center text-black/80 shrink-0">
            <button
              type="button"
              className="md:hidden p-1.5 rounded-lg hover:bg-gray-100 cursor-pointer shrink-0"
              onClick={() => setIsMobileSearchOpen(true)}
              aria-label="Open search"
            >
              <HugeiconsIcon icon={Search01Icon} size={22} />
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
              className="p-1.5 rounded-lg hover:bg-gray-100 shrink-0"
              aria-label="Discover products"
              title="Discover"
            >
              <HugeiconsIcon icon={DiscoverCircleIcon} size={22} />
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
              className="p-1.5 rounded-lg hover:bg-gray-100 shrink-0"
              aria-label="My Orders"
              title="Orders"
            >
              <HugeiconsIcon icon={ReceiptDollarIcon} size={22} />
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
              className="p-1.5 rounded-lg hover:bg-gray-100 shrink-0"
              aria-label="Help and FAQ"
              title="Help"
            >
              <HugeiconsIcon icon={MessageQuestionIcon} size={22} />
            </Link>
          </div>
        </div>
      )}
    </>
  );
};

export default Navbar;
