import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Analytics } from "@vercel/analytics/next";
import { SITE } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.name}: ${SITE.tagline}`, template: `%s | ${SITE.name}` },
  description: SITE.description,
  openGraph: { siteName: SITE.name, type: "website", locale: "en_AU" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#047857" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-AU">
      <body className="min-h-screen flex flex-col">
        <header className="bg-white/90 backdrop-blur border-b border-slate-200 sticky top-0 z-20">
          <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
            <Link href="/" className="flex items-center gap-2 font-bold text-brand-800 whitespace-nowrap">
              <span className="inline-grid place-items-center w-7 h-7 rounded-lg bg-brand-700 text-white text-sm">$</span>
              {SITE.name}
            </Link>
            <nav className="flex items-center gap-0 sm:gap-1 text-sm text-slate-600 whitespace-nowrap">
              <Link className="px-2 sm:px-3 py-2 rounded-md hover:bg-slate-100" href="/">Compare</Link>
              <Link className="px-2 sm:px-3 py-2 rounded-md hover:bg-slate-100" href="/changes">Rate changes</Link>
              <Link className="px-3 py-2 rounded-md hover:bg-slate-100 hidden sm:block" href="/banks">Banks</Link>
              <Link className="px-3 py-2 rounded-md hover:bg-slate-100 hidden sm:block" href="/how-it-works">How it works</Link>
            </nav>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-slate-200 bg-white mt-16">
          <div className="max-w-6xl mx-auto px-4 py-8 text-xs text-slate-500 space-y-3 leading-relaxed">
            <p>
              <b className="text-slate-700">General information only, not financial advice.</b> {SITE.name} shows factual
              information from product data that banks publish under the Consumer Data Right. It does not consider your
              objectives, financial situation or needs. Rates and conditions can change at any time; always read the
              bank&apos;s terms before opening an account. We don&apos;t cover every product on the market, and we may receive a
              commission when you click through to some banks — this never changes the order of results.
            </p>
            <p className="flex flex-wrap gap-4">
              <Link href="/how-it-works" className="hover:underline">How it works</Link>
              <Link href="/banks" className="hover:underline">All banks</Link>
              <Link href="/privacy" className="hover:underline">Privacy</Link>
              <span>© {new Date().getFullYear()} {SITE.name}</span>
            </p>
          </div>
        </footer>
        <Analytics />
      </body>
    </html>
  );
}
