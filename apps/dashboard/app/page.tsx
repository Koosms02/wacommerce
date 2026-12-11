import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import sellerBeadwork from "@/assets/landing/seller-beadwork.jpg";
import sellerPhone from "@/assets/landing/seller-phone.jpg";
import { BusinessTabs } from "@/components/landing/BusinessTabs";
import { APP_NAME } from "@/lib/config";

export const metadata: Metadata = {
  title: `${APP_NAME}: your shop, open on WhatsApp`,
  description:
    "An AI sales assistant on your own WhatsApp number. It answers customers from your catalogue, takes the order and sends a Yoco payment link.",
};

// A plain <a>, not <Link>: signed-out visitors are redirected to the sign-in service on another
// domain, which a client-side (fetch) navigation cannot follow.
const START_HREF = "/onboarding";

const GREETINGS = ["Sawubona", "Molo", "Hallo", "Dumela", "Hello", "Lumela", "Avuxeni", "Ndaa", "Thobela"];

const GOALS = [
  {
    title: "Answer every customer",
    text: "Prices, sizes, delivery fees and opening hours, answered in seconds from your own product list.",
    tone: "bg-brand-700 text-white",
    sub: "text-brand-100",
  },
  {
    title: "Take orders while you sleep",
    text: "The assistant writes up the order, adds delivery and checks it with the customer before you wake up.",
    tone: "bg-white text-ink-950 ring-1 ring-inset ring-ink-200",
    sub: "text-ink-700",
  },
  {
    title: "Get paid in the chat",
    text: "It sends a Yoco payment link, so customers can pay by card without leaving WhatsApp.",
    tone: "bg-marigold-300 text-ink-950",
    sub: "text-marigold-950",
  },
];

const STEPS = [
  ["Tell us about your shop", "Name, area and how you like to talk to customers."],
  ["Add your products", "Snap your stock or a price list. We turn it into a product list you can check."],
  ["Connect Yoco", "Paste your Yoco key once. Customers pay you directly."],
  ["Connect WhatsApp", "Customers keep chatting to the number they already know."],
];

export default function LandingPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-white text-ink-950">
      {/* Announcement */}
      <div className="bg-brand-900 px-5 py-2.5 text-center text-sm text-brand-50">
        Now open for South African sellers.{" "}
        <a href={START_HREF} className="font-semibold text-white underline decoration-marigold underline-offset-4">
          Set up in about 15 minutes
        </a>
      </div>

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-ink-200/70 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-6 px-5 py-3.5 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5" aria-label={`${APP_NAME} home`}>
            <Logo />
            <span className="font-display text-lg font-bold tracking-tight">{APP_NAME}</span>
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
            {[
              ["#what", "What it does"],
              ["#business", "Who it’s for"],
              ["#payments", "Payments"],
              ["#how", "How setup works"],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                className="rounded-lg px-3 py-2 text-[0.9375rem] font-medium text-ink-700 transition-colors hover:bg-ink-100 hover:text-ink-950"
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <a
              href={START_HREF}
              className="hidden min-h-11 items-center rounded-full px-4 text-[0.9375rem] font-semibold text-ink-800 transition-colors hover:bg-ink-100 sm:inline-flex"
            >
              Sign in
            </a>
            <a
              href={START_HREF}
              className="inline-flex min-h-11 items-center rounded-full bg-brand-700 px-5 text-[0.9375rem] font-semibold text-white transition-colors hover:bg-brand-800"
            >
              Get started
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pt-10 pb-16 sm:px-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-10 lg:pt-16 lg:pb-24">
          <div className="min-w-0">
            <p className="lp-rise mb-6 inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1.5 text-sm font-semibold text-brand-900">
              <span className="size-2 rounded-full bg-marigold" aria-hidden />
              Made for South African small businesses
            </p>
            <h1 className="lp-rise font-display text-[2.75rem] font-extrabold leading-[0.98] tracking-[-0.03em] [animation-delay:80ms] sm:text-6xl lg:text-[4.75rem]">
              Your shop, open on{" "}
              <span className="relative isolate whitespace-nowrap text-brand-700">
                WhatsApp
                <Underline />
              </span>{" "}
              all night.
            </h1>
            <p className="lp-rise mt-6 max-w-xl text-lg leading-relaxed text-ink-700 [animation-delay:160ms] sm:text-xl">
              An AI assistant on your own WhatsApp number answers customers from your catalogue, takes the order and
              sends a Yoco payment link.
            </p>
            <div className="lp-rise mt-8 flex flex-col gap-3 [animation-delay:240ms] sm:flex-row">
              <a
                href={START_HREF}
                className="group inline-flex min-h-14 items-center justify-center gap-3 rounded-full bg-brand-700 px-7 text-lg font-semibold text-white transition hover:bg-brand-800 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-marigold"
              >
                Set up your shop
                <Arrow />
              </a>
              <a
                href="#what"
                className="inline-flex min-h-14 items-center justify-center rounded-full px-7 text-lg font-semibold text-ink-900 ring-1 ring-inset ring-ink-300 transition hover:bg-ink-50 hover:ring-ink-400"
              >
                See what it does
              </a>
            </div>
            <ul className="lp-rise mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[0.9375rem] text-ink-700 [animation-delay:320ms]">
              {["Your own WhatsApp number", "Paid into your Yoco account", "About 15 minutes to set up"].map((t) => (
                <li key={t} className="flex items-center gap-2">
                  <Check />
                  {t}
                </li>
              ))}
            </ul>
          </div>

          <HeroVisual />
        </section>

        {/* Languages ribbon */}
        <div className="overflow-hidden border-y border-ink-200 bg-ink-50 py-5" aria-label="Greets customers in their language">
          <div className="lp-marquee flex w-max gap-10 font-display text-2xl font-bold text-ink-800 sm:text-3xl" aria-hidden>
            {[...GREETINGS, ...GREETINGS].map((g, i) => (
              <span key={i} className="flex items-center gap-10">
                {g}
                <span className="text-marigold">✦</span>
              </span>
            ))}
          </div>
        </div>

        {/* Goals */}
        <section id="what" className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 py-20 sm:px-8 lg:py-28" aria-labelledby="what-title">
          <h2 id="what-title" className="max-w-2xl font-display text-4xl font-extrabold leading-[1.02] tracking-[-0.02em] sm:text-5xl">
            What would you like help with?
          </h2>
          <div className="mt-12 grid gap-4 lg:grid-cols-3">
            {GOALS.map((g) => (
              <article key={g.title} className={`flex flex-col justify-between gap-4 rounded-2xl p-7 sm:p-8 lg:min-h-56 lg:gap-8 ${g.tone}`}>
                <h3 className="font-display text-2xl font-bold leading-tight tracking-[-0.01em] sm:text-[1.75rem]">{g.title}</h3>
                <p className={`text-lg leading-relaxed ${g.sub}`}>{g.text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Business types */}
        <section id="business" className="scroll-mt-24 bg-ink-50 py-20 lg:py-28" aria-labelledby="business-title">
          <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
            <h2
              id="business-title"
              className="mb-10 max-w-2xl font-display text-4xl font-extrabold leading-[1.02] tracking-[-0.02em] sm:text-5xl"
            >
              Built for the way you sell
            </h2>
            <BusinessTabs />
          </div>
        </section>

        {/* Payments */}
        <section id="payments" className="scroll-mt-24 bg-brand-900 text-white" aria-labelledby="payments-title">
          <div className="mx-auto grid w-full max-w-6xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_1.1fr] lg:py-28">
            <div>
              <h2 id="payments-title" className="font-display text-4xl font-extrabold leading-[1.02] tracking-[-0.02em] sm:text-5xl">
                Your money goes <span className="text-marigold">straight to you</span>
              </h2>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-brand-100">
                Payments run through your own Yoco account. Customers pay by card from a link in the chat, and the money
                lands with you.
              </p>
            </div>
            <dl className="grid gap-px overflow-hidden rounded-2xl bg-white/10 sm:grid-cols-2">
              {[
                ["We never hold your money", "Yoco pays you directly, the same as your card machine."],
                ["A payment link in the chat", "Customers tap, pay by card and get a receipt."],
                ["Your key stays secret", "Your Yoco key is stored encrypted and never shown again."],
                ["You stay in charge", "Take over any chat yourself, any time."],
              ].map(([t, d]) => (
                <div key={t} className="bg-brand-900 p-6 sm:p-7">
                  <dt className="text-lg font-semibold">{t}</dt>
                  <dd className="mt-2 leading-relaxed text-brand-100">{d}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Setup steps */}
        <section id="how" className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 py-20 sm:px-8 lg:py-28" aria-labelledby="how-title">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <h2 id="how-title" className="max-w-xl font-display text-4xl font-extrabold leading-[1.02] tracking-[-0.02em] sm:text-5xl">
              Set up in four steps, on your phone
            </h2>
            <p className="text-lg text-ink-700">About 15 minutes. No tech skills.</p>
          </div>
          <ol className="mt-12 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="flex flex-col gap-3 border-t-2 border-ink-950 pt-5">
                <span className="font-display text-4xl font-extrabold text-brand-700">{i + 1}</span>
                <h3 className="text-xl font-semibold leading-snug">{title}</h3>
                <p className="leading-relaxed text-ink-700">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Final call to action */}
        <section className="px-5 pb-20 sm:px-8 lg:pb-28">
          <div className="mx-auto grid max-w-6xl overflow-hidden rounded-2xl bg-ink-950 text-white md:grid-cols-[1.2fr_0.8fr]">
            <div className="lp-dots flex flex-col items-start gap-8 px-7 py-12 sm:px-12 sm:py-16">
              <div>
              <h2 className="max-w-xl font-display text-4xl font-extrabold leading-[1.02] tracking-[-0.02em] sm:text-5xl">
                Ready when your customers are.
              </h2>
              <p className="mt-4 max-w-md text-lg text-ink-300">Set up today and let your assistant answer tonight’s chats.</p>
              </div>
              <a
                href={START_HREF}
                className="group inline-flex min-h-14 shrink-0 items-center gap-3 rounded-full bg-marigold px-7 text-lg font-semibold text-ink-950 transition hover:brightness-105 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-white"
              >
                Set up your shop
                <Arrow />
              </a>
            </div>
            <div className="relative min-h-72 md:min-h-full">
              <Image
                src={sellerPhone}
                alt="A young woman smiling at her phone"
                fill
                sizes="(min-width: 768px) 40vw, 100vw"
                placeholder="blur"
                className="object-cover object-[50%_30%]"
              />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-ink-200">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-10 text-sm text-ink-700 sm:px-8 md:flex-row md:justify-between">
          <div className="flex items-center gap-2.5">
            <Logo />
            <span className="font-display text-base font-bold text-ink-950">{APP_NAME}</span>
          </div>
          <div className="max-w-xl">
            <p>
              Customer messages are processed by an AI provider outside South Africa, as explained during setup (POPIA).
            </p>
            <p className="mt-2">© {APP_NAME}. Payments by Yoco. WhatsApp is a trademark of Meta Platforms, Inc.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** A seller's photo with a made-up assistant conversation over it. The chat text is decorative; the hero copy says the same. */
function HeroVisual() {
  return (
    <figure className="lp-rise relative mx-auto w-full max-w-[30rem] [animation-delay:200ms] lg:mr-0">
      <div className="absolute -top-4 -right-4 -z-10 size-28 rounded-full bg-marigold" aria-hidden />
      <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-brand-100">
        <Image
          src={sellerBeadwork}
          alt="A smiling South African businesswoman wearing a beaded headband and necklace"
          fill
          priority
          sizes="(min-width: 1024px) 30rem, 92vw"
          placeholder="blur"
          className="object-cover object-[50%_25%]"
        />
      </div>
      <div
        className="absolute -bottom-6 left-3 w-[17.5rem] overflow-hidden rounded-2xl bg-[#efe7da] shadow-[0_24px_50px_-20px_rgba(20,35,26,0.55)] ring-1 ring-black/5 sm:-left-8 sm:w-[19rem]"
        aria-hidden
      >
        <div className="flex items-center gap-2.5 bg-brand-800 px-3.5 py-2.5 text-white">
          <span className="grid size-8 place-items-center rounded-full bg-marigold font-display text-sm font-bold text-ink-950">N</span>
          <div className="leading-tight">
            <p className="text-sm font-semibold">Nomsa’s Beadwork</p>
            <p className="text-xs text-brand-100">replies instantly</p>
          </div>
        </div>
        <div className="flex flex-col gap-2 p-3 text-[0.875rem] leading-snug">
          <Bubble from="customer" delay={600}>Hi! How much is the beaded headband?</Bubble>
          <Bubble from="shop" delay={1400}>
            It’s <b>R280</b>, with delivery to Durban for R60.
          </Bubble>
          <Bubble from="shop" delay={2200}>
            <span className="flex items-center justify-between gap-3 font-semibold text-brand-800">
              Pay R340 securely <Arrow small />
            </span>
          </Bubble>
        </div>
      </div>
      <figcaption className="sr-only">
        Example: a customer asks about a beaded headband, the assistant quotes the price and delivery, then sends a
        payment link.
      </figcaption>
    </figure>
  );
}

function Bubble({
  from,
  delay,
  children,
}: {
  from: "customer" | "shop";
  delay: number;
  children: React.ReactNode;
}) {
  const side =
    from === "customer"
      ? "self-end rounded-br-md bg-brand-100"
      : "self-start rounded-bl-md bg-white";
  return (
    <p className={`lp-pop max-w-[85%] rounded-2xl px-3.5 py-2.5 shadow-sm ${side}`} style={{ animationDelay: `${delay}ms` }}>
      {children}
    </p>
  );
}

function Check() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className="size-5 shrink-0 text-brand-700">
      <circle cx="10" cy="10" r="9" fill="currentColor" opacity="0.12" />
      <path d="m6 10.5 2.6 2.5L14 7.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
      <path d="M16 2.5c7.5 0 13.5 5.7 13.5 12.8S23.5 28 16 28c-1.9 0-3.7-.4-5.3-1L4 29l1.8-5.7A12.5 12.5 0 0 1 2.5 15.3C2.5 8.2 8.5 2.5 16 2.5Z" fill="#17633b" />
      <path d="M10 12.5h12l-1.3 7.2a1.5 1.5 0 0 1-1.5 1.3h-6.4a1.5 1.5 0 0 1-1.5-1.3L10 12.5Zm3-1.5a3 3 0 0 1 6 0" fill="none" stroke="#f2b544" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Underline() {
  return (
    <svg viewBox="0 0 300 20" preserveAspectRatio="none" className="lp-draw absolute bottom-[0.02em] left-[-0.04em] -z-10 h-[0.2em] w-[calc(100%+0.08em)]" aria-hidden>
      <path d="M3 14C70 5 160 3 297 9" fill="none" stroke="#f2b544" strokeWidth="12" strokeLinecap="round" pathLength={1} />
    </svg>
  );
}

function Arrow({ small = false }: { small?: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className={`${small ? "size-4" : "size-5"} transition group-hover:translate-x-1`} aria-hidden>
      <path d="M4 10h11m-4-5 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
