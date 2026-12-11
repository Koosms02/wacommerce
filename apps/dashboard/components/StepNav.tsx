import Link from "next/link";
import type { ReactNode } from "react";

/** Sticky bottom bar on phones so the main action is always within thumb reach. */
export function StepNav({ back, children }: { back?: string | null; children: ReactNode }) {
  return (
    <div className="sticky bottom-0 -mx-5 mt-2 flex items-center gap-3 border-t border-stone-200 bg-stone-50/95 px-5 py-4 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0">
      {back && (
        <Link
          href={back}
          className="inline-flex min-h-12 items-center rounded-xl px-4 text-base font-semibold text-stone-700 hover:bg-stone-100"
        >
          Back
        </Link>
      )}
      <div className="ml-auto flex flex-1 justify-end sm:flex-none">{children}</div>
    </div>
  );
}
