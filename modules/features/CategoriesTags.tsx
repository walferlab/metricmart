"use client";

import { useMemo, useState, useRef, useEffect } from "react";
import Link from "next/link";
import {
  AiSearch02Icon,
  ArrowRight01Icon,
  BookOpen01Icon,
  Briefcase01Icon,
  Calendar03Icon,
  Cancel01Icon,
  CodeIcon,
  Folder01Icon,
  GraduationScrollIcon,
  Layers01Icon,
  Note01Icon,
  PaintBrush01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { useProductCategories } from "@/lib/products/hooks";
import { groupLiveCategories } from "@/lib/products/categories";
import { trackButtonClick } from "@/lib/analytics";
import type { ProductCategorySummary } from "@/lib/products/types";

const MAX_INITIAL_CARDS = 8;

function resolveCategoryIcon(categoryName: string): IconSvgElement {
  const lower = categoryName.toLowerCase();
  if (
    lower.includes("code") ||
    lower.includes("program") ||
    lower.includes("snippet")
  ) {
    return CodeIcon;
  }
  if (
    lower.includes("course") ||
    lower.includes("learn") ||
    lower.includes("online") ||
    lower.includes("workshop")
  ) {
    return GraduationScrollIcon;
  }
  if (
    lower.includes("note") ||
    lower.includes("study") ||
    lower.includes("cheat")
  ) {
    return Note01Icon;
  }
  if (lower.includes("guide") || lower.includes("book")) {
    return BookOpen01Icon;
  }
  if (
    lower.includes("planner") ||
    lower.includes("calendar") ||
    lower.includes("journal")
  ) {
    return Calendar03Icon;
  }
  if (lower.includes("business") || lower.includes("finance")) {
    return Briefcase01Icon;
  }
  if (
    lower.includes("design") ||
    lower.includes("template") ||
    lower.includes("art")
  ) {
    return PaintBrush01Icon;
  }
  if (
    lower.includes("digital") ||
    lower.includes("asset") ||
    lower.includes("bundle")
  ) {
    return Layers01Icon;
  }
  return Folder01Icon;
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

  const visibleCards = useMemo(
    () => categories.slice(0, MAX_INITIAL_CARDS),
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
    <section
      aria-label="Categories"
      className="w-full flex flex-col gap-5 relative"
      ref={pickerRef}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] text-[#0A0D14]">
          Browse by category
        </h2>

        {categories.length > 0 && (
          <button
            type="button"
            onClick={() => setIsSearchOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-semibold bg-white hover:bg-[#F1F5F9] border border-black/[0.08] text-[#0A0D14] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <HugeiconsIcon icon={AiSearch02Icon} size={14} strokeWidth={1.6} />
            <span>All ({categories.length})</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 w-full">
        {visibleCards.map((item) => {
          const icon = resolveCategoryIcon(item.category);

          return (
            <Link
              key={item.category}
              href={`/discover?category=${encodeURIComponent(item.category)}`}
              onClick={() =>
                trackButtonClick({
                  label: `category_tile_${item.category}`,
                  location: "home_categories",
                  destination: `/discover?category=${item.category}`,
                })
              }
              className="group bg-white hover:border-[#0071E3]/30 hover:shadow-[0_6px_18px_rgba(15,23,42,0.06)] border border-black/[0.07] rounded-2xl p-5 transition-all flex flex-col justify-between gap-4 min-w-0"
            >
              <div className="flex items-start justify-between gap-3">
                <HugeiconsIcon
                  icon={icon}
                  size={34}
                  strokeWidth={1.6}
                  className="w-8 h-8 text-[#3A3D45] group-hover:text-[#0A0D14] transition-colors shrink-0"
                />
                <HugeiconsIcon
                  icon={ArrowRight01Icon}
                  size={16}
                  strokeWidth={1.7}
                  className="text-[#0071E3] opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-1"
                />
              </div>

              <div className="flex flex-col gap-1 min-w-0">
                <p className="text-[15px] font-semibold tracking-[-0.015em] text-[#0A0D14] leading-snug">
                  {item.category}
                </p>
                <span className="text-xs font-medium text-[#64748B] tabular-nums">
                  {item.product_count}{" "}
                  {item.product_count === 1 ? "product" : "products"}
                </span>
              </div>
            </Link>
          );
        })}
      </div>

      {isSearchOpen && (
        <div className="absolute right-0 top-12 w-full sm:w-80 bg-white border border-black/[0.08] rounded-3xl shadow-[0_18px_50px_rgba(0,0,0,0.12)] p-3.5 flex flex-col gap-3 z-40">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-xs font-semibold text-ink-primary">
              All categories
            </span>
            <button
              type="button"
              onClick={() => setIsSearchOpen(false)}
              aria-label="Close category picker"
              className="w-7 h-7 rounded-full hover:bg-surface-secondary inline-flex items-center justify-center text-ink-secondary cursor-pointer transition-colors"
            >
              <HugeiconsIcon icon={Cancel01Icon} size={14} strokeWidth={1.6} />
            </button>
          </div>

          <div className="relative flex items-center">
            <HugeiconsIcon
              icon={AiSearch02Icon}
              size={14}
              strokeWidth={1.6}
              className="absolute left-3.5 text-ink-muted pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a category"
              autoFocus
              className="w-full h-9 pl-9 pr-3 text-xs font-medium bg-surface-secondary border border-black/10 focus:bg-white focus:border-[#0071E3] rounded-full outline-none ring-0 shadow-none text-ink-primary placeholder:text-ink-muted transition-colors"
            />
          </div>

          <div className="max-h-64 overflow-y-auto scrollbar-none flex flex-col gap-2">
            {groupedCategories.length === 0 ? (
              <p className="text-xs font-medium text-ink-muted py-4 text-center">
                No matching categories
              </p>
            ) : (
              groupedCategories.map((group) => (
                <div key={group.id} className="flex flex-col gap-0.5">
                  <span className="px-3 py-1 text-[11px] font-semibold text-ink-muted">
                    {group.label}
                  </span>
                  {group.categories.map((cat) => (
                    <Link
                      key={cat.category}
                      href={`/discover?category=${encodeURIComponent(cat.category)}`}
                      onClick={() => setIsSearchOpen(false)}
                      className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium text-ink-primary hover:bg-surface-secondary transition-colors"
                    >
                      <span>{cat.category}</span>
                      <span className="text-[11px] font-medium text-ink-muted tabular-nums shrink-0">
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
    </section>
  );
}
