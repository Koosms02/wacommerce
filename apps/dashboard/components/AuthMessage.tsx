import Link from "next/link";
import { APP_NAME } from "@/lib/config";
import { BrandMark, buttonClass } from "./ui";

export function AuthMessage({ title, text }: { title: string; text: string }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-5 py-12">
      <p className="flex items-center gap-2">
        <BrandMark className="size-8" />
        <span className="font-display text-lg font-bold tracking-tight text-ink-950">{APP_NAME}</span>
      </p>
      <h1 className="font-display text-[1.75rem] font-bold leading-[1.12] tracking-[-0.02em] text-ink-950">{title}</h1>
      <p className="text-base leading-relaxed text-ink-700">{text}</p>
      <Link href="/auth/login" className={buttonClass("primary", "mt-2")}>
        Sign in
      </Link>
    </main>
  );
}
