import Link from "next/link";
export default function NotFound() {
  return (
    <div className="max-w-xl mx-auto px-4 py-20 text-center">
      <h1 className="text-2xl font-bold">We couldn&apos;t find that page</h1>
      <p className="text-slate-600 mt-2">The account may have been withdrawn by the bank.</p>
      <Link href="/" className="inline-block mt-6 rounded-xl bg-brand-700 text-white px-5 py-3">Compare savings accounts</Link>
    </div>
  );
}
