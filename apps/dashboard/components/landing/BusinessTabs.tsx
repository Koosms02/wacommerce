"use client";

import Image, { type StaticImageData } from "next/image";
import { useId, useState, type KeyboardEvent } from "react";
import basketWeaver from "@/assets/landing/basket-weaver.jpg";
import fabricPrints from "@/assets/landing/fabric-prints.jpg";
import foodPlantain from "@/assets/landing/food-plantain.jpg";

type Msg = { from: "customer" | "shop"; text: string };

const TYPES: {
  key: string;
  label: string;
  title: string;
  text: string;
  points: string[];
  photo: { src: StaticImageData; alt: string; position: string };
  chat: Msg[];
}[] = [
  {
    key: "food",
    label: "Food and bakes",
    title: "Orders for Saturday, sorted on Thursday night",
    text: "Customers ask what’s fresh, what it costs and when you deliver. The assistant knows your menu and your delivery days.",
    points: ["Answers price and stock questions", "Takes orders with delivery or collection", "Sends the payment link straight away"],
    photo: { src: foodPlantain, alt: "A street-food seller roasting plantain under market umbrellas", position: "50% 55%" },
    chat: [
      { from: "customer", text: "Do you have chocolate cake for Saturday?" },
      { from: "shop", text: "Yes! A 20 cm chocolate cake is R280. Collect in Soweto or delivery for R50. Shall I book one?" },
      { from: "customer", text: "Delivery please" },
      { from: "shop", text: "Booked for Saturday. Your total is R330. Pay here to confirm." },
    ],
  },
  {
    key: "fashion",
    label: "Clothing and beauty",
    title: "Every size and colour question, answered",
    text: "Sizes, colours and what’s still in stock. The assistant checks your product options so customers don’t wait for you.",
    points: ["Knows your sizes and colours", "Suggests other options when something sold out", "Hands tricky chats over to you"],
    photo: { src: fabricPrints, alt: "Folded wax-print fabrics in bright colours, stacked for sale", position: "50% 50%" },
    chat: [
      { from: "customer", text: "Is the green dress available in size 36?" },
      { from: "shop", text: "Size 36 in green sold out, but we have it in navy for R450. Want to see a photo?" },
      { from: "customer", text: "Yes please" },
      { from: "shop", text: "Here it is. It ships in 2 days to Durban for R80." },
    ],
  },
  {
    key: "crafts",
    label: "Crafts and home",
    title: "Custom orders without the back and forth",
    text: "Handmade goods come with questions. The assistant explains sizes, lead times and delivery, and calls you in for custom requests.",
    points: ["Explains lead times and sizes", "Collects details for custom orders", "Calls you in when a person is needed"],
    photo: { src: basketWeaver, alt: "A woman weaving a round grass basket by hand", position: "60% 50%" },
    chat: [
      { from: "customer", text: "Can you make a basket with my name on it?" },
      { from: "shop", text: "We can! Name baskets start at R420 and take 5 days. I’ll ask Thandi to confirm the design with you." },
    ],
  },
];

/** "Built for the way you sell": accessible tabs (arrow keys move between tabs). */
export function BusinessTabs() {
  const [active, setActive] = useState(0);
  const id = useId();
  const type = TYPES[active];

  function onKey(e: KeyboardEvent<HTMLButtonElement>) {
    const delta = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const next = (active + delta + TYPES.length) % TYPES.length;
    setActive(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  }

  return (
    <div className="flex flex-col gap-8">
      <div role="tablist" aria-label="Business types" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:px-0">
        {TYPES.map((t, i) => (
          <button
            key={t.key}
            id={`${id}-tab-${i}`}
            role="tab"
            type="button"
            aria-selected={i === active}
            aria-controls={`${id}-panel`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={onKey}
            className={`min-h-11 shrink-0 rounded-full px-5 text-base font-semibold whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35 ${
              i === active ? "bg-ink-950 text-white" : "bg-white text-ink-800 ring-1 ring-inset ring-ink-300 hover:ring-ink-400"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-${active}`}
        key={type.key}
        className="lp-fade grid items-center gap-10 lg:grid-cols-[1fr_1fr] lg:gap-16"
      >
        <div className="flex flex-col gap-5">
          <h3 className="font-display text-3xl font-bold leading-[1.08] tracking-[-0.02em] text-ink-950 sm:text-4xl">
            {type.title}
          </h3>
          <p className="max-w-[52ch] text-lg leading-relaxed text-ink-700">{type.text}</p>
          <ul className="flex flex-col gap-3">
            {type.points.map((p) => (
              <li key={p} className="flex items-start gap-3 text-base text-ink-900">
                <svg viewBox="0 0 20 20" aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-700">
                  <circle cx="10" cy="10" r="9" fill="currentColor" opacity="0.12" />
                  <path d="m6 10.5 2.6 2.5L14 7.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {p}
              </li>
            ))}
          </ul>
        </div>

        <figure className="relative pb-24 sm:pb-16">
          <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-ink-200">
            <Image
              src={type.photo.src}
              alt={type.photo.alt}
              fill
              sizes="(min-width: 1024px) 34rem, 92vw"
              placeholder="blur"
              className="object-cover"
              style={{ objectPosition: type.photo.position }}
            />
          </div>
          <div
            aria-label={`Example chat: ${type.label}`}
            className="absolute right-3 bottom-0 left-3 flex flex-col gap-2 rounded-2xl bg-[#efe7da] p-3 text-[0.9rem] leading-snug shadow-[0_24px_50px_-20px_rgba(20,35,26,0.55)] ring-1 ring-black/5 sm:left-auto sm:w-[22rem]"
          >
            {type.chat.slice(0, 2).map((m, i) => (
              <p
                key={i}
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 shadow-sm ${
                  m.from === "customer" ? "self-end rounded-br-md bg-brand-100 text-ink-950" : "self-start rounded-bl-md bg-white text-ink-900"
                }`}
              >
                {m.text}
              </p>
            ))}
          </div>
          <figcaption className="sr-only">Example conversation with an assistant set up by the shop.</figcaption>
        </figure>
      </div>
    </div>
  );
}
