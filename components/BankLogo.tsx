"use client";
import { useState } from "react";

export default function BankLogo({ src, name, size = 44 }: { src: string | null; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const initials = name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const usable = src && !failed && !/No-logo-available/i.test(src);
  return (
    <div
      className="shrink-0 rounded-xl border border-slate-200 bg-white grid place-items-center overflow-hidden"
      style={{ width: size, height: size }}
    >
      {usable ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src!} alt="" loading="lazy" referrerPolicy="no-referrer" className="max-w-[85%] max-h-[85%] object-contain" onError={() => setFailed(true)} />
      ) : (
        <span className="text-xs font-bold text-slate-500">{initials || "?"}</span>
      )}
    </div>
  );
}
