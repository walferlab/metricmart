"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import {
  AiSearch02Icon,
  DashboardSquare01Icon,
  PreferenceHorizontalIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useProductCategories } from "@/lib/products/hooks";
import { groupLiveCategories } from "@/lib/products/categories";
import type { ProductSortOption, SearchSortOption } from "@/lib/products/types";

export const LISTING_SORT_OPTIONS: Array<{
  label: string;
  value: ProductSortOption;
}> = [
  { label: "Newest", value: "newest" },
  { label: "Top Rated", value: "rating" },
  { label: "Price: low to high", value: "price_asc" },
  { label: "Price: high to low", value: "price_desc" },
  { label: "Most viewed", value: "popular" },
];

export const SEARCH_SORT_OPTIONS: Array<{
  label: string;
  value: SearchSortOption;
}> = [{ label: "Relevance", value: "relevance" }, ...LISTING_SORT_OPTIONS];

interface FiltersProps {
  mode?: "listing" | "search";
  category: string | null;
  sortBy: string;
  onCategoryChange: (category: string | null) => void;
  onSortChange: (sort: string) => void;
}

export default function Filters({
  mode = "listing",
  category,
  sortBy,
  onCategoryChange,
  onSortChange,
}: FiltersProps) {
  const [isSortOpen, setIsSortOpen] = useState(false);
  const [isCatPickerOpen, setIsCatPickerOpen] = useState(false);
  const [catSearch, setCatSearch] = useState("");
  const sortDropdownRef = useRef<HTMLDivElement>(null);
  const catPickerRef = useRef<HTMLDivElement>(null);

  const { data: categories = [] } = useProductCategories();

  const sortOptions =
    mode === "search" ? SEARCH_SORT_OPTIONS : LISTING_SORT_OPTIONS;
  const defaultSort = mode === "search" ? "relevance" : "newest";
  const activeSortLabel =
    sortOptions.find((option) => option.value === sortBy)?.label ??
    sortOptions[0].label;
  const isSortActive = sortBy !== defaultSort;

  const filteredModalCategories = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.category.toLowerCase().includes(q));
  }, [categories, catSearch]);

  const groupedModalCategories = useMemo(
    () => groupLiveCategories(filteredModalCategories),
    [filteredModalCategories]
  );

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        sortDropdownRef.current &&
        !sortDropdownRef.current.contains(event.target as Node)
      ) {
        setIsSortOpen(false);
      }
      if (
        catPickerRef.current &&
        !catPickerRef.current.contains(event.target as Node)
      ) {
        setIsCatPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="flex flex-row items-center justify-end gap-2 shrink-0">
      {categories.length > 0 && (
        <div className="relative shrink-0" ref={catPickerRef}>
          <button
            type="button"
            onClick={() => {
              setIsSortOpen(false);
              setIsCatPickerOpen((prev) => !prev);
            }}
            aria-expanded={isCatPickerOpen}
            aria-label={category ? `Category: ${category}` : "Categories"}
            title={category ? `Category: ${category}` : "Categories"}
            className={`h-9 w-9 sm:w-auto sm:px-4 inline-flex items-center justify-center gap-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer shrink-0 ${
              category || isCatPickerOpen
                ? "bg-ink-primary text-white"
                : "bg-surface-secondary text-ink-primary hover:bg-[#EAEAEF]"
            }`}
          >
            <HugeiconsIcon
              icon={DashboardSquare01Icon}
              size={15}
              strokeWidth={1.5}
            />
            <span className="hidden sm:inline">Categories</span>
          </button>

          {isCatPickerOpen && (
            <div className="absolute right-0 top-11 w-64 max-w-[calc(100vw-2rem)] bg-white/95 backdrop-blur-xl border border-black/[0.08] rounded-3xl shadow-[0_18px_50px_rgba(0,0,0,0.12)] z-30 p-3 flex flex-col gap-2.5">
              <div className="relative flex items-center">
                <HugeiconsIcon
                  icon={AiSearch02Icon}
                  size={14}
                  strokeWidth={1.5}
                  className="absolute left-3.5 text-ink-muted pointer-events-none"
                />
                <input
                  type="text"
                  value={catSearch}
                  onChange={(e) => setCatSearch(e.target.value)}
                  placeholder="Filter categories"
                  aria-label="Filter categories"
                  autoFocus
                  className="w-full h-9 pl-9 pr-3 text-xs bg-surface-secondary border border-black/10 focus:bg-white focus:border-[#0071E3] rounded-full outline-none ring-0 shadow-none text-ink-primary placeholder:text-ink-muted transition-colors"
                />
              </div>

              <div className="max-h-60 overflow-y-auto scrollbar-none flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => {
                    onCategoryChange(null);
                    setIsCatPickerOpen(false);
                  }}
                  className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs text-left cursor-pointer transition-colors ${
                    !category
                      ? "bg-surface-secondary font-semibold text-ink-primary"
                      : "text-ink-body hover:bg-surface-secondary"
                  }`}
                >
                  <span>All categories</span>
                  {!category && (
                    <HugeiconsIcon
                      icon={Tick02Icon}
                      size={14}
                      strokeWidth={1.8}
                      className="text-ink-primary"
                    />
                  )}
                </button>

                {groupedModalCategories.length === 0 ? (
                  <p className="px-3 py-3 text-xs text-ink-muted text-center">
                    No matching categories
                  </p>
                ) : (
                  groupedModalCategories.map((group) => (
                    <div key={group.id} className="flex flex-col gap-0.5 pt-1">
                      <span className="px-3 py-0.5 text-[11px] font-semibold text-ink-muted">
                        {group.label}
                      </span>
                      {group.categories.map((cat) => {
                        const isSelected =
                          category?.trim().toLowerCase() ===
                          cat.category.trim().toLowerCase();
                        return (
                          <button
                            key={cat.category}
                            type="button"
                            onClick={() => {
                              onCategoryChange(cat.category);
                              setIsCatPickerOpen(false);
                            }}
                            className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs text-left cursor-pointer transition-colors ${
                              isSelected
                                ? "bg-surface-secondary text-ink-primary font-semibold"
                                : "text-ink-body hover:bg-surface-secondary"
                            }`}
                          >
                            <span className="truncate">{cat.category}</span>
                            <span className="text-[11px] text-ink-muted tabular-nums shrink-0">
                              {cat.product_count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="relative shrink-0" ref={sortDropdownRef}>
        <button
          type="button"
          onClick={() => {
            setIsCatPickerOpen(false);
            setIsSortOpen((prev) => !prev);
          }}
          className={`h-9 w-9 sm:w-auto sm:px-4 inline-flex items-center justify-center gap-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer shrink-0 ${
            isSortActive || isSortOpen
              ? "bg-ink-primary text-white"
              : "bg-surface-secondary text-ink-primary hover:bg-[#EAEAEF]"
          }`}
          aria-label={`Sort: ${activeSortLabel}`}
          title={`Sort: ${activeSortLabel}`}
          aria-expanded={isSortOpen}
        >
          <HugeiconsIcon
            icon={PreferenceHorizontalIcon}
            size={15}
            strokeWidth={1.5}
          />
          <span className="hidden sm:inline">{activeSortLabel}</span>
        </button>

        {isSortOpen && (
          <div className="absolute right-0 top-11 flex flex-col p-1.5 gap-0.5 rounded-2xl bg-white/95 backdrop-blur-xl w-52 z-30 shadow-[0_18px_50px_rgba(0,0,0,0.12)] border border-black/[0.08]">
            {sortOptions.map((option) => {
              const active = sortBy === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    onSortChange(option.value);
                    setIsSortOpen(false);
                  }}
                  className={`flex items-center justify-between text-left px-3.5 py-2 text-xs rounded-xl transition-colors cursor-pointer ${
                    active
                      ? "bg-surface-secondary text-ink-primary font-semibold"
                      : "text-ink-body hover:bg-surface-secondary"
                  }`}
                >
                  <span>{option.label}</span>
                  {active && (
                    <HugeiconsIcon
                      icon={Tick02Icon}
                      size={14}
                      strokeWidth={1.8}
                      className="text-ink-primary"
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
