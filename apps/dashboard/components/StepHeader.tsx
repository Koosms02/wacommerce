import type { ReactNode } from "react";

export function StepHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="flex flex-col gap-2">
      <h1 className="text-2xl font-bold tracking-tight text-stone-900 text-balance">{title}</h1>
      {children && <div className="text-base leading-relaxed text-stone-700">{children}</div>}
    </header>
  );
}
