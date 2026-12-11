import type { ReactNode } from "react";

/** Page title in the brand display face, with a short plain-English explanation. */
export function StepHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="flex flex-col gap-2.5">
      <h1 className="font-display text-[1.75rem] font-bold leading-[1.12] tracking-[-0.02em] text-ink-950 sm:text-[2rem]">
        {title}
      </h1>
      {children && <div className="max-w-[60ch] text-base leading-relaxed text-ink-700 text-pretty">{children}</div>}
    </header>
  );
}
