import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./ui";

/** Sticky bottom bar on phones so the main action is always within thumb reach. */
export function StepNav({ back, children }: { back?: string | null; children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-5 mt-4 flex items-center gap-3 border-t border-ink-200 bg-white/95 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-lift)] backdrop-blur-sm sm:static sm:mx-0 sm:mt-6 sm:border-0 sm:bg-transparent sm:px-0 sm:pt-0 sm:shadow-none sm:backdrop-blur-none">
      {back && (
        <Link
          href={back}
          className="inline-flex min-h-12 items-center gap-1.5 rounded-xl pr-4 pl-3 text-base font-semibold text-ink-700 transition-colors duration-150 hover:bg-ink-100 hover:text-ink-900 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35"
        >
          <Icon name="arrow-left" className="size-4" />
          Back
        </Link>
      )}
      <div className="ml-auto flex flex-1 justify-end sm:flex-none">{children}</div>
    </div>
  );
}
