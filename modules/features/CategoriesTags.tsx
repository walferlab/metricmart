"use client";

import { useMemo, useState, useRef, useEffect } from "react";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { AiSearch02Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Planner from "@/public/Category_Images/planner.png";
import Template from "@/public/Category_Images/template.png";
import Courses from "@/public/Category_Images/courses.png";
import CodeSnippets from "@/public/Category_Images/codesnippets.png";
import Guides from "@/public/Category_Images/guides.png";
import Hacks from "@/public/Category_Images/hacks.png";
import Notes from "@/public/Category_Images/notes.png";
import Business from "@/public/Category_Images/business.png";
import Comic from "@/public/Category_Images/comic.png";
import Language from "@/public/Category_Images/language.png";
import Explore from "@/public/Category_Images/explore.png";
import { useProductCategories } from "@/lib/products/hooks";
import { groupLiveCategories } from "@/lib/products/categories";
import { trackButtonClick } from "@/lib/analytics";
import type { ProductCategorySummary } from "@/lib/products/types";

const MAX_INITIAL_CHIPS = 12;

function resolveCategoryIcon(categoryName: string): StaticImageData {
  const lower = categoryName.toLowerCase();
  if (lower.includes("note") || lower.includes("swipe") || lower.includes("cheat")) return Notes;
  if (lower.includes("program") || lower.includes("code") || lower.includes("snippet")) return CodeSnippets;
  if (lower.includes("course")) return Courses;
  if (lower.includes("language")) return Language;
  if (lower.includes("template") || lower.includes("design")) return Template;
  if (lower.includes("comic")) return Comic;
  if (lower.includes("planner")) return Planner;
  if (lower.includes("hack")) return Hacks;
  if (lower.includes("business")) return Business;
  if (lower.includes("guide")) return Guides;
  return Explore;
}

export default function CategoriesTags({
  initialCategories,
}: {
  initialCategories?: ProductCategorySummary[];
}) {
  const { data: categories = [] } = useProductCategories(initialCategories);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const pickerRef = useRef<HTMLDivElement>(null);

  const visibleChips = useMemo(
    () => categories.slice(0, MAX_INITIAL_CHIPS),
    [categories]
  );

  const filteredCategories = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.category.toLowerCase().includes(q));
  }, [categories, query]);

  const groupedCategories = useMemo(
    () => groupLiveCategories(filteredCategories),
    [filteredCategories]
  );

  useEffect(() => {
    if (!isSearchOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [isSearchOpen]);

  return (
    <div className="w-full flex flex-col gap-3 relative" ref={pickerRef}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base sm:text-lg font-general font-bold tracking-tight text-zinc-800">
          Browse Categories
        </h2>

        <div className="flex items-center gap-2 shrink-0">
          {categories.length > 0 && (
            <button
              type="button"
              onClick={() => setIsSearchOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-general font-medium bg-gray-100 hover:bg-gray-200 text-gray-700 border border-gray-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <HugeiconsIcon icon={AiSearch02Icon} size={13} />
              <span>All ({categories.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* Horizontally scrollable compact category chips */}
      <div className="w-full flex flex-row items-start overflow-x-auto scrollbar-none gap-4 sm:gap-6 py-0.5">
        {visibleChips.map((item) => (
          <Link
            key={item.category}
            href={`/discover?category=${encodeURIComponent(item.category)}`}
            onClick={() =>
              trackButtonClick({
                label: `category_chip_${item.category}`,
                location: "home_categories",
                destination: `/discover?category=${item.category}`,
              })
            }
            className="shrink-0 group"
          >
            <div className="flex flex-col items-center gap-1.5 w-20 sm:w-22">
              <div className="p-3 rounded-full border border-gray-300 w-16 sm:w-18 h-16 sm:h-18 bg-gray-100 group-hover:border-blue-400 group-hover:bg-blue-50/40 transition-colors flex items-center justify-center">
                <Image
                  src={resolveCategoryIcon(item.category)}
                  alt={item.category}
                  width={44}
                  height={44}
                  className="object-contain"
                />
              </div>
              <p className="text-xs sm:text-sm font-medium text-gray-700 font-general text-center line-clamp-1 w-full">
                {item.category}
              </p>
              <span className="text-[11px] text-gray-400 font-general -mt-1">
                {item.product_count} {item.product_count === 1 ? "item" : "items"}
              </span>
            </div>
          </Link>
        ))}

        <Link href="/discover" className="shrink-0 group">
          <div className="flex flex-col items-center gap-1.5 w-20 sm:w-22">
            <div className="p-3 rounded-full border border-gray-300 w-16 sm:w-18 h-16 sm:h-18 bg-gray-100 group-hover:border-blue-400 group-hover:bg-blue-50/40 transition-colors flex items-center justify-center">
              <Image
                src={Explore}
                alt="Explore more"
                width={44}
                height={44}
                className="object-contain"
              />
            </div>
            <p className="text-xs sm:text-sm font-medium text-gray-700 font-general text-center whitespace-nowrap">
              Explore all
            </p>
          </div>
        </Link>
      </div>

      {/* Searchable full category dropdown for large category lists */}
      {isSearchOpen && (
        <div className="w-full sm:max-w-md bg-white border border-gray-200 rounded-2xl shadow-xl p-3 flex flex-col gap-2.5 z-30">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-general font-semibold text-gray-700">
              Search all categories
            </span>
            <button
              type="button"
              onClick={() => setIsSearchOpen(false)}
              aria-label="Close category search"
              className="p-1 rounded-full hover:bg-gray-100 text-gray-500 cursor-pointer"
            >
              <HugeiconsIcon icon={Cancel01Icon} size={14} />
            </button>
          </div>

          <div className="relative flex items-center">
            <HugeiconsIcon
              icon={AiSearch02Icon}
              size={14}
              className="absolute left-3 text-gray-400 pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type a category name..."
              autoFocus
              className="w-full pl-8 pr-3 py-2 text-xs font-general bg-gray-100 border border-gray-200 rounded-xl outline-none focus:border-blue-500 text-gray-900"
            />
          </div>

          <div className="max-h-64 overflow-y-auto scrollbar-none flex flex-col gap-2">
            {groupedCategories.length === 0 ? (
              <p className="text-xs font-general font-medium text-gray-400 py-4 text-center">
                No categories match &ldquo;{query.trim()}&rdquo;
              </p>
            ) : (
              groupedCategories.map((group) => (
                <div key={group.id} className="flex flex-col gap-0.5">
                  <span className="px-3 py-1 text-[10px] font-general font-semibold uppercase tracking-wider text-gray-400">
                    {group.label}
                  </span>
                  {group.categories.map((cat) => (
                    <Link
                      key={cat.category}
                      href={`/discover?category=${encodeURIComponent(cat.category)}`}
                      onClick={() => setIsSearchOpen(false)}
                      className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-general font-medium text-gray-800 hover:bg-gray-100 transition-colors"
                    >
                      <span className="truncate">{cat.category}</span>
                      <span className="text-[11px] text-gray-500 shrink-0">
                        {cat.product_count}
                      </span>
                    </Link>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
