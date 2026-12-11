import Link from "next/link";
import type { ReactNode } from "react";
import { APP_NAME } from "@/lib/config";

/** Temporary page frame for Products and Payments; the full app shell arrives in build step 6. */
export function SimplePage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex w-full max-w-xl items-center justify-between px-5 py-4">
          <p className="text-sm font-bold tracking-tight text-brand-800">{APP_NAME}</p>
          <Link href="/onboarding" className="text-sm font-semibold text-brand-800 underline">
            Setup
          </Link>
        </div>
      </div>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-5 pt-6 pb-10">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {children}
      </main>
    </div>
  );
}
