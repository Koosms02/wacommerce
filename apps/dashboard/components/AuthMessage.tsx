import Link from "next/link";
import { APP_NAME } from "@/lib/config";

export function AuthMessage({ title, text }: { title: string; text: string }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-5 py-10">
      <p className="text-sm font-semibold text-brand-700">{APP_NAME}</p>
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="text-base text-stone-700">{text}</p>
      <Link
        href="/auth/login"
        className="inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-700 px-5 text-base font-semibold text-white hover:bg-brand-800"
      >
        Sign in
      </Link>
    </main>
  );
}
