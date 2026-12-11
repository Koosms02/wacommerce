"use client";

import { Suspense, useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { APP_NAME } from "@/lib/config";
import { BrandMark, Icon, type IconName } from "./ui";

type NavItem = { href: string; label: string; icon: IconName; soon?: boolean };

/** Main sections after onboarding. Orders arrive in a later phase. */
const NAV: NavItem[] = [
  { href: "/chats", label: "Chats", icon: "chats" },
  { href: "/products", label: "Products", icon: "box" },
  { href: "/profile", label: "Business profile", icon: "store" },
  { href: "/settings", label: "Assistant settings", icon: "sparkle" },
  { href: "/payments", label: "Payments", icon: "card" },
  { href: "/whatsapp", label: "WhatsApp", icon: "chat" },
  { href: "/orders", label: "Orders", icon: "receipt", soon: true },
];

function Brand() {
  return (
    <Link href="/products" className="flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35">
      <BrandMark className="size-7" />
      <span className="font-display text-base font-bold tracking-tight text-ink-950">{APP_NAME}</span>
    </Link>
  );
}

function SignOut({ className = "" }: { className?: string }) {
  return (
    <form action="/auth/logout" method="post" className={className}>
      <button
        type="submit"
        className="inline-flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-sm font-semibold text-ink-700 transition-colors duration-150 hover:bg-ink-100 hover:text-ink-950 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35"
      >
        <Icon name="logout" className="size-[1.125rem]" />
        Sign out
      </button>
    </form>
  );
}

function SoonBadge() {
  return (
    <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[0.6875rem] font-semibold text-ink-700">Soon</span>
  );
}

function SidebarNav({ pathname }: { pathname?: string }) {
  const isActive = (href: string) => Boolean(pathname && (pathname === href || pathname.startsWith(`${href}/`)));
  return (
    <ul className="flex flex-col gap-0.5">
      {NAV.map((item) => (
        <li key={item.href}>
          {item.soon ? (
            <span
              aria-disabled="true"
              className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-[0.9375rem] font-medium text-ink-600"
            >
              <Icon name={item.icon} className="size-5 text-ink-400" />
              {item.label}
              <span className="ml-auto">
                <SoonBadge />
              </span>
            </span>
          ) : (
            <Link
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-[0.9375rem] font-medium text-ink-800 transition-colors duration-150 hover:bg-ink-100 hover:text-ink-950 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35 aria-[current=page]:bg-brand-50 aria-[current=page]:font-semibold aria-[current=page]:text-brand-900"
            >
              <Icon name={item.icon} className={`size-5 ${isActive(item.href) ? "text-brand-700" : "text-ink-500"}`} />
              {item.label}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

function TabNav({ pathname }: { pathname?: string }) {
  const isActive = (href: string) => Boolean(pathname && (pathname === href || pathname.startsWith(`${href}/`)));
  const activeTab = useRef<HTMLAnchorElement>(null);

  // On phones, bring the current section's tab into view.
  useEffect(() => {
    activeTab.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  return (
    <ul className="flex w-max gap-2 px-5 pb-3">
      {NAV.map((item) => (
        <li key={item.href}>
          {item.soon ? (
            <span
              aria-disabled="true"
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-dashed border-ink-300 px-4 text-[0.9375rem] font-medium whitespace-nowrap text-ink-600"
            >
              {item.label}
              <SoonBadge />
            </span>
          ) : (
            <Link
              ref={isActive(item.href) ? activeTab : undefined}
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className="inline-flex min-h-11 items-center rounded-full border border-ink-300 bg-white px-4 text-[0.9375rem] font-medium whitespace-nowrap text-ink-800 transition-colors duration-150 hover:border-ink-400 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35 aria-[current=page]:border-brand-700 aria-[current=page]:bg-brand-700 aria-[current=page]:font-semibold aria-[current=page]:text-white"
            >
              {item.label}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Reads the URL; kept inside Suspense so pages with dynamic segments can still prerender. */
function ActiveSidebarNav() {
  return <SidebarNav pathname={usePathname()} />;
}
function ActiveTabNav() {
  return <TabNav pathname={usePathname()} />;
}

/** App frame after onboarding: a sidebar on large screens, a scrollable tab row on phones. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      {/* Large screens: sidebar */}
      <aside className="hidden border-r border-ink-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:shrink-0 lg:flex-col">
        <div className="px-5 pt-5 pb-7">
          <Brand />
        </div>
        <nav aria-label="Main" className="px-3">
          <Suspense fallback={<SidebarNav />}>
            <ActiveSidebarNav />
          </Suspense>
        </nav>
        <SignOut className="mt-auto border-t border-ink-200 p-3" />
      </aside>

      {/* Phones and tablets: header with a scrollable tab row */}
      <header className="border-b border-ink-200 bg-white lg:hidden">
        <div className="mx-auto flex w-full max-w-xl items-center justify-between py-2 pr-2 pl-5">
          <Brand />
          <SignOut />
        </div>
        <nav aria-label="Main" className="no-scrollbar mx-auto max-w-xl overflow-x-auto">
          <Suspense fallback={<TabNav />}>
            <ActiveTabNav />
          </Suspense>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-7 px-5 pt-7 pb-2 sm:pb-12 lg:max-w-2xl lg:px-10 lg:pt-12">
        {children}
      </main>
    </div>
  );
}
