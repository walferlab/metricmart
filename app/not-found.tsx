import NotFoundImg from "@/public/404.png";
import Image from "next/image";
import Link from "next/link";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Page not found",
  description: "The requested page could not be found.",
};

export default function NotFound() {
  return (
    <main className="flex flex-col justify-center items-center gap-5 px-4 py-16 text-center">
      <Image
        src={NotFoundImg}
        alt="Page not found"
        width={320}
        height={320}
        style={{ height: "auto" }}
      />
      <div className="flex flex-col gap-1.5 max-w-md">
        <h1 className="text-2xl font-semibold tracking-[-0.03em] text-ink-primary">
          Page not found
        </h1>
        <p className="text-sm text-ink-secondary">
          The link may have moved or is no longer available.
        </p>
      </div>
      <Link
        href="/"
        className="h-11 px-6 rounded-full bg-apple-blue hover:bg-apple-blue-hover text-white text-sm font-medium inline-flex items-center transition-colors"
      >
        Back to home
      </Link>
    </main>
  );
}
