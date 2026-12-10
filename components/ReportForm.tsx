"use client";
import { useState } from "react";

export default function ReportForm({ productId }: { productId: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");

  if (state === "done") return <p className="text-sm text-brand-800">Thanks, we&apos;ll check it.</p>;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm text-slate-500 underline hover:text-slate-700">
        Spotted something wrong? Tell us
      </button>
    );
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setState("sending");
        const res = await fetch("/api/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId, message, email }) });
        setState(res.ok ? "done" : "error");
      }}
    >
      <textarea required maxLength={2000} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What's wrong? e.g. the bonus needs 5 card purchases, not 2" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email (optional, if you'd like a reply)" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      <button disabled={state === "sending"} className="rounded-lg bg-slate-800 text-white px-4 py-2 text-sm">Send</button>
      {state === "error" && <span className="text-sm text-rose-700 ml-2">Couldn&apos;t send, please try again.</span>}
    </form>
  );
}
