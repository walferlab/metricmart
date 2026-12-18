"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import {
  AiSearch02Icon,
  DashboardSquare01Icon,
  PreferenceHorizontalIcon,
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
  { label: "Price: low - high", value: "price_asc" },
  { label: "Price: high - low", value: "price_desc" },
  { label: "Popular", value: "popular" },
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
      {/* Grouped Searchable Category Picker (Icon-only) */}
      {categories.length > 0 && (
        <div className="relative shrink-0" ref={catPickerRef}>
          <button
            type="button"
            onClick={() => {
              setIsSortOpen(false);
              setIsCatPickerOpen((prev) => !prev);
            }}
            aria-expanded={isCatPickerOpen}
            aria-label={category ? `Category: ${category}` : "Browse categories"}
            title={category ? `Category: ${category}` : "Browse categories"}
            className={`w-9 h-9 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer shrink-0 ${
              category || isCatPickerOpen
                ? "bg-neutral-900 text-white border-neutral-900"
                : "bg-gray-100 border-gray-200 text-black/80 hover:bg-gray-200"
            }`}
          >
            <HugeiconsIcon icon={DashboardSquare01Icon} size={17} />
          </button>

          {isCatPickerOpen && (
            <div className="absolute right-0 top-11 w-64 max-w-[calc(100vw-2rem)] bg-white border border-gray-200 rounded-xl shadow-xl z-30 p-2 flex flex-col gap-2">
                <div className="relative flex items-center">
                  <HugeiconsIcon
                    icon={AiSearch02Icon}
                    size={14}
                    className="absolute left-2.5 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={catSearch}
                    onChange={(e) => setCatSearch(e.target.value)}
                    placeholder="Filter categories..."
                    aria-label="Filter categories"
                    autoFocus
                    className="w-full pl-8 pr-3 py-1.5 text-xs font-general font-medium bg-gray-100 border border-gray-200 rounded-lg outline-none focus:border-blue-500 text-gray-900"
                  />
                </div>

                <div className="max-h-60 overflow-y-auto scrollbar-none flex flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onCategoryChange(null);
                      setIsCatPickerOpen(false);
                    }}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-general font-medium text-left cursor-pointer ${
                      !category
                        ? "bg-gray-100 font-semibold text-black"
                        : "text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    <span>All Categories</span>
                  </button>

                  {groupedModalCategories.length === 0 ? (
                    <p className="px-2.5 py-3 text-xs font-general font-medium text-gray-400 text-center">
                      No matching categories
                    </p>
                  ) : (
                    groupedModalCategories.map((group) => (
                      <div key={group.id} className="flex flex-col gap-0.5">
                        <span className="px-2.5 py-0.5 text-[10px] font-general font-semibold uppercase tracking-wider text-gray-400">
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
                              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-general font-medium text-left cursor-pointer ${
                                isSelected
                                  ? "bg-blue-50 text-blue-700 font-semibold"
                                  : "text-gray-700 hover:bg-gray-50"
                              }`}
                            >
                              <span className="truncate">{cat.category}</span>
                              <span className="text-[11px] text-gray-400 shrink-0">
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

      {/* Sort Action (Icon-only) */}
      <div className="relative shrink-0" ref={sortDropdownRef}>
        <button
          type="button"
          onClick={() => {
            setIsCatPickerOpen(false);
            setIsSortOpen((prev) => !prev);
          }}
          className={`w-9 h-9 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer shrink-0 ${
            isSortActive || isSortOpen
              ? "bg-neutral-900 text-white border-neutral-900"
              : "bg-gray-100 border-gray-200 text-black/80 hover:bg-gray-200"
          }`}
          aria-label={`Sort products: ${activeSortLabel}`}
          title={`Sort: ${activeSortLabel}`}
          aria-expanded={isSortOpen}
        >
          <HugeiconsIcon icon={PreferenceHorizontalIcon} size={17} />
        </button>

        {isSortOpen && (
          <div className="absolute right-0 top-11 flex flex-col p-1 gap-1 rounded-xl bg-white w-44 z-30 shadow-lg border border-gray-200">
            {sortOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => {
                  onSortChange(option.value);
                  setIsSortOpen(false);
                }}
                className={`text-left px-3 py-2 text-xs font-general font-medium rounded-lg transition-colors cursor-pointer ${
                  sortBy === option.value
                    ? "bg-gray-100 text-black font-semibold"
                    : "text-gray-700 hover:bg-gray-100/70"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
