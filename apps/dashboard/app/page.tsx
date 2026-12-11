import type { Metadata } from "next";
import Link from "next/link";
import { Bricolage_Grotesque } from "next/font/google";
import { APP_NAME } from "@/lib/config";

const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-bricolage",
  weight: ["500", "700", "800"],
});

export const metadata: Metadata = {
  title: `${APP_NAME}: your shop, open on WhatsApp`,
  description:
    "An AI sales assistant on your own WhatsApp number. It answers customers from your catalogue, takes the order and sends a Yoco payment link.",
};

/** Signed-out visitors are sent to sign in by proxy.ts; signed-in sellers resume onboarding. */
const START_HREF = "/onboarding";

const STEPS = [
  {
    title: "Tell us about your shop",
    body: "Your name, what you sell, where you deliver and how you like to talk to customers.",
  },
  {
    title: "Add your products",
    body: "Snap your stock or your price list. We turn the photos into a product list you can check and fix.",
  },
  {
    title: "Connect Yoco",
    body: "Paste your Yoco key once. Customers pay you directly. We never hold your money.",
  },
  {
    title: "Connect your WhatsApp number",
    body: "Your customers keep chatting to the number they already know.",
  },
];

const GREETINGS = ["Sawubona", "Molo", "Hallo", "Dumela", "Hello", "Lumela", "Avuxeni"];

export default function LandingPage() {
  return (
    <div className={`${display.variable} lp-paper flex min-h-full flex-1 flex-col text-[#14231a]`}>
      {/* Header */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5" aria-label={`${APP_NAME} home`}>
          <Logo />
          <span className="font-display text-lg font-bold tracking-tight">{APP_NAME}</span>
        </Link>
        <Link
          href={START_HREF}
          className="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-brand-800 underline-offset-4 hover:underline"
        >
          Sign in
        </Link>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pb-16 pt-6 sm:px-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-8 lg:pb-24 lg:pt-12">
          <div className="min-w-0">
            <p className="lp-rise mb-5 inline-flex items-center gap-2 rounded-full border border-[#14231a]/15 bg-white/60 px-3 py-1.5 text-sm font-medium">
              <span className="size-2 rounded-full bg-marigold" aria-hidden />
              Made for South African small shops
            </p>
            <h1 className="lp-rise font-display text-[2.7rem] font-extrabold leading-[0.95] tracking-[-0.03em] [animation-delay:80ms] sm:text-6xl lg:text-[5.25rem]">
              Your shop,
              <br />
              open on
              <br />
              <span className="relative isolate whitespace-nowrap text-brand-700">
                WhatsApp
                <Underline />
              </span>
              <br />
              all night.
            </h1>
            <p className="lp-rise mt-7 max-w-xl text-lg leading-relaxed text-[#14231a]/75 [animation-delay:160ms] sm:text-xl">
              An AI assistant on your own WhatsApp number answers customers from your catalogue,
              takes the order and sends a Yoco payment link, even while you sleep.
            </p>
            <div className="lp-rise mt-9 flex flex-col gap-4 [animation-delay:240ms] sm:flex-row sm:items-center">
              <Link
                href={START_HREF}
                className="group inline-flex min-h-14 items-center justify-center gap-3 rounded-full bg-brand-700 px-7 text-lg font-semibold text-white shadow-[0_10px_30px_-10px_rgba(23,99,59,0.7)] transition hover:bg-brand-800 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-marigold"
              >
                Set up your shop
                <Arrow />
              </Link>
              <p className="text-sm text-[#14231a]/65">
                About 15 minutes.
                <br className="hidden sm:block" /> Works on your phone.
              </p>
            </div>
          </div>

          <ChatPreview />
        </section>

        {/* Greetings ribbon */}
        <div className="overflow-hidden border-y border-[#14231a]/10 bg-brand-900 py-4 text-brand-50" aria-hidden>
          <div className="lp-marquee flex w-max gap-10 font-display text-2xl font-bold sm:text-3xl">
            {[...GREETINGS, ...GREETINGS].map((g, i) => (
              <span key={i} className="flex items-center gap-10">
                {g}
                <span className="text-marigold">✦</span>
              </span>
            ))}
          </div>
        </div>

        {/* How it works */}
        <section className="mx-auto w-full max-w-6xl px-5 py-20 sm:px-8 lg:py-28" aria-labelledby="how">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand-700">How setup works</p>
            <h2 id="how" className="mt-3 font-display text-4xl font-extrabold leading-[1.02] tracking-[-0.02em] sm:text-5xl">
              Four steps. No tech skills.
            </h2>
          </div>
          <ol className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li
                key={step.title}
                className="relative rounded-3xl border border-[#14231a]/10 bg-white/70 p-6 transition hover:-translate-y-1 hover:border-brand-600/40 hover:bg-white"
              >
                <span className="font-display text-5xl font-extrabold text-marigold">{i + 1}</span>
                <h3 className="mt-4 text-lg font-semibold leading-snug">{step.title}</h3>
                <p className="mt-2 leading-relaxed text-[#14231a]/70">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Benefits */}
        <section className="mx-auto w-full max-w-6xl px-5 pb-20 sm:px-8 lg:pb-28" aria-labelledby="why">
          <h2 id="why" className="sr-only">
            Why sellers use {APP_NAME}
          </h2>
          <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
            <article className="flex flex-col justify-between gap-10 rounded-3xl bg-brand-700 p-8 text-white sm:p-10 lg:row-span-2">
              <p className="font-display text-3xl font-bold leading-tight tracking-[-0.01em] sm:text-4xl">
                “Is the large one still available?” gets an answer in seconds, not hours.
              </p>
              <p className="max-w-md text-lg leading-relaxed text-brand-100">
                The assistant answers from your own products, prices, delivery fees and opening hours.
                When it can’t help, it hands the chat to you.
              </p>
            </article>
            <Benefit title="Your money goes straight to you">
              Payments go through your own Yoco account. We never touch the money.
            </Benefit>
            <Benefit title="Speaks your customers’ languages">
              English, isiZulu, isiXhosa, Afrikaans, Sesotho, Setswana and more.
            </Benefit>
          </div>
        </section>

        {/* Final call to action */}
        <section className="px-5 pb-20 sm:px-8 lg:pb-28">
          <div className="lp-dots mx-auto flex max-w-6xl flex-col items-start gap-8 overflow-hidden rounded-[2rem] bg-[#14231a] px-7 py-12 text-white sm:px-12 sm:py-16 lg:flex-row lg:items-center lg:justify-between">
            <h2 className="max-w-xl font-display text-4xl font-extrabold leading-[1.02] tracking-[-0.02em] sm:text-5xl">
              Ready when your customers are.
            </h2>
            <Link
              href={START_HREF}
              className="inline-flex min-h-14 items-center gap-3 rounded-full bg-marigold px-7 text-lg font-semibold text-[#14231a] transition hover:brightness-105 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-white"
            >
              Set up your shop
              <Arrow />
            </Link>
          </div>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-6xl px-5 pb-10 text-sm text-[#14231a]/60 sm:px-8">
        <p>
          Customer messages are processed by an AI provider outside South Africa, as explained during setup
          (POPIA).
        </p>
        <p className="mt-2">
          © {APP_NAME}. Payments by Yoco. WhatsApp is a trademark of Meta Platforms, Inc.
        </p>
      </footer>
    </div>
  );
}

function Benefit({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="rounded-3xl border border-[#14231a]/10 bg-white/70 p-8">
      <h3 className="font-display text-2xl font-bold tracking-[-0.01em]">{title}</h3>
      <p className="mt-3 text-lg leading-relaxed text-[#14231a]/70">{children}</p>
    </article>
  );
}

/** A made-up conversation showing what the assistant does. Decorative; the text is also in the hero copy. */
function ChatPreview() {
  return (
    <figure className="lp-rise relative mx-auto w-full max-w-[22rem] [animation-delay:200ms]">
      <div className="absolute -inset-6 -z-10 rotate-3 rounded-[3rem] bg-marigold/30" aria-hidden />
      <div className="overflow-hidden rounded-[2.4rem] border-[6px] border-[#14231a] bg-[#efe7da] shadow-[0_30px_60px_-25px_rgba(20,35,26,0.55)]">
        <div className="flex items-center gap-3 bg-brand-800 px-4 py-3.5 text-white">
          <span className="grid size-9 place-items-center rounded-full bg-marigold font-display font-bold text-[#14231a]">
            T
          </span>
          <div className="leading-tight">
            <p className="font-semibold">Thandi’s Baskets</p>
            <p className="text-xs text-brand-100">replies instantly</p>
          </div>
        </div>
        <div className="flex min-h-[25rem] flex-col gap-2.5 p-4 text-[0.95rem] leading-snug" aria-hidden>
          <Bubble from="customer" delay={500}>Hi! Do you still have the big woven basket?</Bubble>
          <Bubble from="shop" delay={1300}>
            Yes! The large basket is <b>R350</b>. Delivery to Soweto is R60, or collect free in Maboneng.
          </Bubble>
          <Bubble from="customer" delay={2200}>Delivery please 🙏</Bubble>
          <Bubble from="shop" delay={3000}>
            Done. Your total is R410.
            <span className="mt-2 flex items-center justify-between rounded-xl bg-white px-3 py-2.5 font-semibold text-brand-800">
              Pay R410 securely <Arrow small />
            </span>
          </Bubble>
        </div>
      </div>
      <figcaption className="sr-only">
        Example: a customer asks about a basket, the assistant quotes the price and delivery fee, then sends a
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
