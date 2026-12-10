import Link from "next/link";

const MESSAGES: Record<string, [string, string]> = {
  confirmed: ["You're all set ✓", "We've emailed you your best accounts right now, and we'll let you know when something better comes along."],
  unsubscribed: ["You've been unsubscribed", "You won't get any more emails from us. You can sign up again any time."],
  invalid: ["That link didn't work", "It may have expired. Try signing up again from the calculator."],
};

export default async function Subscribed({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "invalid" } = await searchParams;
  const [title, body] = MESSAGES[status] ?? MESSAGES.invalid;
  return (
    <div className="max-w-xl mx-auto px-4 py-20 text-center">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="text-slate-600 mt-2">{body}</p>
      <Link href="/" className="inline-block mt-6 rounded-xl bg-brand-700 text-white px-5 py-3">Back to the calculator</Link>
    </div>
  );
}
