"use client";
import { useState } from "react";
import type { Profile } from "@/lib/types";

export default function SubscribeForm({ profile, currentProductId }: { profile: Profile; currentProductId: string | null }) {
  const [email, setEmail] = useState("");
  const [hp, setHp] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, profile, currentProductId, website: hp }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Something went wrong");
      setState("done");
      setMsg(data.message || "Check your inbox to confirm.");
    } catch (err: any) {
      setState("error");
      setMsg(err.message);
    }
  }

  if (state === "done") return <p className="mt-3 text-sm font-medium text-brand-800">✓ {msg}</p>;
  return (
    <form onSubmit={submit} className="mt-3 flex flex-col sm:flex-row gap-2">
      <input
        type="email" required placeholder="you@example.com" autoComplete="email"
        value={email} onChange={(e) => setEmail(e.target.value)}
        className="flex-1 rounded-lg border border-brand-200 bg-white px-3 py-2"
      />
      <input type="text" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} className="hidden" aria-hidden />
      <button disabled={state === "sending"} className="rounded-lg bg-brand-700 text-white px-4 py-2 font-medium hover:bg-brand-800 disabled:opacity-60">
        {state === "sending" ? "Saving…" : "Alert me"}
      </button>
      {state === "error" && <p className="text-sm text-rose-700 sm:basis-full">{msg}</p>}
    </form>
  );
}
