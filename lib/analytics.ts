"use client";

import { sendGAEvent } from "@next/third-parties/google";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

export type ConsentChoice = "granted" | "denied";

export interface GaProductItem {
  item_id: string;
  item_name: string;
  item_category?: string;
  item_brand?: string;
  price: number;
  discount?: number;
  quantity?: number;
  coupon?: string;
  index?: number;
}

export const GA_MEASUREMENT_ID =
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || "";

export const IS_GA_DEBUG = process.env.NEXT_PUBLIC_GA_DEBUG === "true";

export const IS_GA_ENABLED =
  Boolean(GA_MEASUREMENT_ID) &&
  (process.env.NODE_ENV === "production" || IS_GA_DEBUG);

export const CONSENT_COOKIE_NAME = "mm_ga_consent";

export const CROSS_DOMAIN_LIST = [
  "metricmart.in",
  "www.metricmart.in",
  "sellers.metricmart.in",
];

export function isExcludedAnalyticsPath(pathname?: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/_next")
  );
}

function getCurrentPath(): string {
  if (typeof window === "undefined") return "/";
  return window.location.pathname || "/";
}

function canSendEvents(): boolean {
  if (typeof window === "undefined") return false;
  if (!IS_GA_ENABLED) return false;
  if (isExcludedAnalyticsPath(getCurrentPath())) return false;
  return true;
}

function emitGaEvent(eventName: string, params: Record<string, unknown>) {
  if (!canSendEvents()) return;
  const payload = IS_GA_DEBUG ? { ...params, debug_mode: true } : params;
  sendGAEvent("event", eventName, payload);
}

function callGtag(...args: unknown[]) {
  if (typeof window === "undefined") return;
  if (typeof window.gtag === "function") {
    window.gtag(...args);
    return;
  }
  const win = window as unknown as { dataLayer?: unknown[] };
  win.dataLayer = win.dataLayer || [];
  win.dataLayer.push(args);
}

export function getSavedConsentChoice(): ConsentChoice | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${CONSENT_COOKIE_NAME}=`));

  if (match) {
    const val = decodeURIComponent(match.split("=").slice(1).join("="));
    if (val === "granted" || val === "denied") return val;
  }

  try {
    const stored = window.localStorage.getItem(CONSENT_COOKIE_NAME);
    if (stored === "granted" || stored === "denied") return stored;
  } catch {
    // Ignore storage access failure
  }
  return null;
}

export function persistConsentChoice(choice: ConsentChoice): void {
  if (typeof document === "undefined") return;

  const isProdMetricMart =
    window.location.hostname === "metricmart.in" ||
    window.location.hostname.endsWith(".metricmart.in");
  const domainPart = isProdMetricMart ? "; domain=.metricmart.in" : "";
  const securePart = window.location.protocol === "https:" ? "; Secure" : "";
  const maxAgeSeconds = 180 * 24 * 60 * 60;

  document.cookie = `${CONSENT_COOKIE_NAME}=${choice}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax${domainPart}${securePart}`;

  try {
    window.localStorage.setItem(CONSENT_COOKIE_NAME, choice);
  } catch {
    // Ignore storage failure
  }

  callGtag("consent", "update", {
    analytics_storage: choice,
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
}

/**
 * Reads the anonymous GA4 client_id from the `_ga` cookie (never PII)
 * so server-side Measurement Protocol backups stitch cleanly to the browser session.
 */
export function getGaClientIdFromCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("_ga="));
  if (!match) return null;

  const value = decodeURIComponent(match.split("=").slice(1).join("="));
  // Standard `_ga` format: GA1.1.<client_id_part1>.<client_id_part2>
  const parts = value.split(".");
  if (parts.length >= 4) {
    const cid = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
    return /^\d+\.\d+$/.test(cid) ? cid : null;
  }
  return null;
}

function normalizeGaItem(item: GaProductItem) {
  return {
    item_id: item.item_id,
    item_name: item.item_name,
    ...(item.item_category ? { item_category: item.item_category } : {}),
    item_brand: item.item_brand || "Metricmart",
    price: Number(item.price) || 0,
    ...(item.discount && item.discount > 0 ? { discount: item.discount } : {}),
    quantity: item.quantity ?? 1,
    ...(item.coupon ? { coupon: item.coupon } : {}),
    ...(typeof item.index === "number" ? { index: item.index } : {}),
    currency: "INR",
  };
}

export function setGaUserIdentity(
  userId: string | null,
  userRole: "buyer" | "seller"
) {
  if (!IS_GA_ENABLED || typeof window === "undefined") return;
  if (userId) {
    callGtag("set", { user_id: userId });
  }
  callGtag("set", "user_properties", { user_role: userRole });
}

export function trackViewItemList(params: {
  listId: string;
  listName: string;
  items: GaProductItem[];
}) {
  if (!params.items.length) return;
  emitGaEvent("view_item_list", {
    item_list_id: params.listId,
    item_list_name: params.listName,
    currency: "INR",
    items: params.items.slice(0, 24).map((item, idx) =>
      normalizeGaItem({ ...item, index: item.index ?? idx })
    ),
  });
}

export function trackSelectItem(params: {
  listId: string;
  listName: string;
  item: GaProductItem;
}) {
  emitGaEvent("select_item", {
    item_list_id: params.listId,
    item_list_name: params.listName,
    currency: "INR",
    items: [normalizeGaItem(params.item)],
  });
}

export function trackViewItem(params: {
  item: GaProductItem;
  value: number;
}) {
  emitGaEvent("view_item", {
    currency: "INR",
    value: Number(params.value) || 0,
    items: [normalizeGaItem(params.item)],
  });
}

export function trackSearch(params: {
  searchTerm: string;
  category?: string | null;
  resultsCount?: number;
}) {
  const term = params.searchTerm.trim();
  if (!term) return;
  emitGaEvent("search", {
    search_term: term,
    ...(params.category ? { filter_category: params.category } : {}),
    ...(typeof params.resultsCount === "number"
      ? { results_count: params.resultsCount }
      : {}),
  });
}

export function trackBeginCheckout(params: {
  value: number;
  coupon?: string | null;
  item: GaProductItem;
}) {
  emitGaEvent("begin_checkout", {
    currency: "INR",
    value: Number(params.value) || 0,
    ...(params.coupon ? { coupon: params.coupon } : {}),
    items: [normalizeGaItem({ ...params.item, coupon: params.coupon ?? undefined })],
  });
}

export function trackAddPaymentInfo(params: {
  paymentType: string;
  value: number;
  coupon?: string | null;
  item: GaProductItem;
}) {
  emitGaEvent("add_payment_info", {
    currency: "INR",
    value: Number(params.value) || 0,
    payment_type: params.paymentType,
    ...(params.coupon ? { coupon: params.coupon } : {}),
    items: [normalizeGaItem({ ...params.item, coupon: params.coupon ?? undefined })],
  });
}

export function trackPurchaseOnce(params: {
  transactionId: string;
  value: number;
  coupon?: string | null;
  item: GaProductItem;
}): boolean {
  if (!canSendEvents()) return false;
  if (!params.transactionId) return false;

  const dedupeKey = `mm_ga_purchase_${params.transactionId}`;
  try {
    if (
      window.localStorage.getItem(dedupeKey) === "1" ||
      window.sessionStorage.getItem(dedupeKey) === "1"
    ) {
      return false;
    }
    window.localStorage.setItem(dedupeKey, "1");
    window.sessionStorage.setItem(dedupeKey, "1");
  } catch {
    // Still emit if browser storage is restricted
  }

  emitGaEvent("purchase", {
    transaction_id: params.transactionId,
    value: Number(params.value) || 0,
    tax: 0,
    shipping: 0,
    currency: "INR",
    ...(params.coupon ? { coupon: params.coupon } : {}),
    items: [normalizeGaItem({ ...params.item, coupon: params.coupon ?? undefined })],
  });
  return true;
}

export function trackButtonClick(params: {
  label: string;
  location: string;
  destination?: string;
  itemId?: string;
}) {
  emitGaEvent("ui_button_click", {
    button_label: params.label,
    ui_location: params.location,
    ...(params.destination ? { destination: params.destination } : {}),
    ...(params.itemId ? { item_id: params.itemId } : {}),
  });
}
