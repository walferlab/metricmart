"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AiSearch02Icon,
  ArrowUpRight01Icon,
  DiscoverCircleIcon,
  InstagramIcon,
  MailLove01Icon,
  MessengerIcon,
  MinusSignIcon,
  PlusSignIcon,
  ReceiptDollarIcon,
  TelegramIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

const faqs = [
  {
    question: "How do I buy a digital product?",
    answer:
      "Open any listing, preview the details, and click Buy Now to pay securely with UPI, cards, or net banking.",
  },
  {
    question: "How do free products work?",
    answer:
      "Click Get for Free on any free product page. It creates a free order in your Orders library, opens your download screen immediately, and lets you leave a verified review.",
  },
  {
    question: "Where can I find my downloads and receipts?",
    answer:
      "Visit the Orders page anytime to download paid or free items and manage your verified reviews.",
  },
  {
    question: "Who can leave a product review?",
    answer:
      "Only verified buyers who purchased a paid listing or claimed a free listing can rate and review it. Reviews are posted anonymously as Verified Buyer.",
  },
  {
    question: "I cleared my browser cookies. How do I recover an order?",
    answer:
      "Open the Orders page and click Find Order, then enter your Order ID and the phone number you used at checkout.",
  },
  {
    question: "How do I start selling my own digital products?",
    answer:
      "Click Start Selling in the header to open the creator studio, upload your files, and share your store link.",
  },
];

const SUPPORT_CHANNELS = [
  {
    label: "Email Support",
    description: "Get help with orders & downloads",
    href: "mailto:support@metricmart.in",
    icon: MailLove01Icon,
    color: "#0071E3",
  },
  {
    label: "Instagram DM",
    description: "Quick replies from our team",
    href: "https://www.instagram.com/walferlab/",
    icon: InstagramIcon,
    color: "#E1306C",
  },
  {
    label: "Messenger",
    description: "Chat directly on Facebook",
    href: "https://m.me/walfer.lab",
    icon: MessengerIcon,
    color: "#0084FF",
  },
  {
    label: "Telegram",
    description: "Join updates & support chat",
    href: "https://t.me/metricmart",
    icon: TelegramIcon,
    color: "#26A5E4",
  },
];

export default function HelpPage() {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [query, setQuery] = useState("");

  const filteredFaqs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return faqs;
    return faqs.filter(
      (f) =>
        f.question.toLowerCase().includes(q) ||
        f.answer.toLowerCase().includes(q)
    );
  }, [query]);

  return (
    <main className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-14 flex flex-col gap-12">
      {/* Header + Instant FAQ Search */}
      <div className="flex flex-col items-center text-center gap-4 max-w-xl mx-auto w-full">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-ink-primary">
            Help Center
          </h1>
          <p className="text-sm sm:text-base font-medium text-ink-secondary">
            Answers for buying, downloading, and managing your orders on Metricmart
          </p>
        </div>

        <div className="relative w-full mt-1">
          <HugeiconsIcon
            icon={AiSearch02Icon}
            size={18}
            strokeWidth={1.6}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search help articles"
            aria-label="Search help articles"
            className="w-full h-11 pl-11 pr-4 rounded-full bg-surface-secondary border border-black/10 focus:bg-white focus:border-[#0071E3] outline-none ring-0 shadow-none text-sm font-medium text-ink-primary placeholder:text-ink-muted transition-colors"
          />
        </div>
      </div>

      {/* Quick Shortcut Strip (standalone colored icons, zero boxes around icons) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl mx-auto w-full">
        <Link
          href="/orders"
          className="group flex items-center justify-between gap-3.5 p-5 rounded-2xl border border-black/[0.08] hover:border-[#0071E3]/40 bg-white transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <HugeiconsIcon
              icon={ReceiptDollarIcon}
              size={28}
              strokeWidth={1.6}
              className="w-7 h-7 text-[#0071E3] shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink-primary truncate">
                Track or Restore an Order
              </p>
              <p className="text-xs font-medium text-ink-secondary truncate">
                Download files or recover past purchases
              </p>
            </div>
          </div>
          <HugeiconsIcon
            icon={ArrowUpRight01Icon}
            size={16}
            strokeWidth={1.6}
            className="text-ink-muted group-hover:text-apple-blue shrink-0 transition-colors"
          />
        </Link>

        <Link
          href="/discover"
          className="group flex items-center justify-between gap-3.5 p-5 rounded-2xl border border-black/[0.08] hover:border-[#0071E3]/40 bg-white transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <HugeiconsIcon
              icon={DiscoverCircleIcon}
              size={28}
              strokeWidth={1.6}
              className="w-7 h-7 text-[#5856D6] shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink-primary truncate">
                Browse Products
              </p>
              <p className="text-xs font-medium text-ink-secondary truncate">
                Explore templates, guides, and free items
              </p>
            </div>
          </div>
          <HugeiconsIcon
            icon={ArrowUpRight01Icon}
            size={16}
            strokeWidth={1.6}
            className="text-ink-muted group-hover:text-apple-blue shrink-0 transition-colors"
          />
        </Link>
      </div>

      {/* Open Hairline-Divided FAQ Accordion (all closed by default) */}
      <section aria-label="Frequently asked questions" className="max-w-2xl mx-auto w-full">
        <h2 className="text-xl font-bold tracking-[-0.02em] text-ink-primary mb-3">
          Frequently asked questions
        </h2>

        {filteredFaqs.length === 0 ? (
          <p className="py-10 text-center text-sm font-medium text-ink-secondary border-t border-black/[0.08]">
            No answers matched &ldquo;{query.trim()}&rdquo;.
          </p>
        ) : (
          <div className="divide-y divide-black/[0.08] border-y border-black/[0.08]">
            {filteredFaqs.map((faq, index) => {
              const isOpen = openIndex === index;
              return (
                <div key={faq.question} className="flex flex-col">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenIndex(isOpen ? null : index)}
                    className="w-full flex items-center justify-between gap-4 py-5 text-left cursor-pointer group"
                  >
                    <span className="text-[15px] font-semibold text-ink-primary group-hover:text-apple-blue transition-colors">
                      {faq.question}
                    </span>
                    <HugeiconsIcon
                      icon={isOpen ? MinusSignIcon : PlusSignIcon}
                      size={18}
                      strokeWidth={1.6}
                      className="shrink-0 text-ink-secondary"
                    />
                  </button>

                  {isOpen && (
                    <div className="pb-5 pr-8 text-sm font-medium leading-relaxed text-ink-body">
                      {faq.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Large Assistance Cards (standalone brand-colored Hugeicons, zero circle wrappers) */}
      <section aria-label="Contact support" className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-2xl font-bold tracking-[-0.02em] text-ink-primary">
            Still need assistance?
          </h2>
          <p className="text-sm font-medium text-ink-secondary">
            Choose the channel that works best for you
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {SUPPORT_CHANNELS.map((channel) => (
            <a
              key={channel.label}
              href={channel.href}
              target={channel.href.startsWith("http") ? "_blank" : undefined}
              rel={
                channel.href.startsWith("http")
                  ? "noopener noreferrer"
                  : undefined
              }
              className="group p-5 rounded-2xl border border-black/[0.08] hover:border-[#0071E3]/40 bg-white transition-colors flex flex-col justify-between gap-5"
            >
              <div className="flex items-start justify-between gap-2">
                <HugeiconsIcon
                  icon={channel.icon}
                  size={32}
                  strokeWidth={1.6}
                  className="w-8 h-8 shrink-0"
                  style={{ color: channel.color }}
                />
                <HugeiconsIcon
                  icon={ArrowUpRight01Icon}
                  size={16}
                  strokeWidth={1.6}
                  className="text-ink-muted group-hover:text-apple-blue transition-colors shrink-0"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[15px] font-semibold text-ink-primary">
                  {channel.label}
                </span>
                <span className="text-xs font-medium text-ink-secondary leading-relaxed">
                  {channel.description}
                </span>
              </div>
            </a>
          ))}
        </div>
      </section>
    </main>
  );
}
