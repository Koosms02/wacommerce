"use client";

import { useRef } from "react";
import type { MessageMedia as Media } from "@wacommerce/shared";
import { Icon, Spinner, type IconName } from "@/components/ui";

const NOUN: Record<Media["kind"], string> = {
  image: "photo",
  video: "video",
  audio: "voice note",
  document: "file",
  sticker: "sticker",
};
const KIND_ICON: Record<Media["kind"], IconName> = {
  image: "camera",
  video: "video",
  audio: "mic",
  document: "file",
  sticker: "camera",
};

/** A photo, video, voice note or file inside a chat bubble. Links last about an hour; the thread refreshes them. */
export function MessageMedia({ media, out }: { media: Media; out: boolean }) {
  const noun = NOUN[media.kind];

  if (media.state !== "ready" || !media.url) {
    const text =
      media.state === "pending"
        ? `Loading ${noun}…`
        : media.state === "too_large"
          ? `This ${noun} is too big to show here. Open WhatsApp on your phone to see it.`
          : `This ${noun} could not be loaded. Ask the customer to send it again.`;
    return (
      <p
        className={`my-1 flex min-h-12 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm leading-snug ${
          out ? "bg-brand-50/70 text-ink-800" : "bg-ink-50 text-ink-800"
        }`}
      >
        {media.state === "pending" ? (
          <Spinner className="size-4 shrink-0 text-ink-500" />
        ) : (
          <Icon
            name={KIND_ICON[media.kind]}
            className="size-[1.125rem] shrink-0 text-ink-500"
          />
        )}
        {text}
      </p>
    );
  }

  switch (media.kind) {
    case "image":
      return <Photo url={media.url} />;
    case "sticker":
      return (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed link, not optimisable
        <img
          src={media.url}
          alt="Sticker"
          loading="lazy"
          className="my-1 size-32 object-contain"
        />
      );
    case "video":
      return (
        <video
          src={media.url}
          controls
          playsInline
          preload="metadata"
          className="my-1 max-h-80 w-full min-w-56 rounded-xl bg-ink-950"
        >
          <a href={media.url}>Download video</a>
        </video>
      );
    case "audio":
      return <VoiceNote url={media.url} />;
    case "document":
      return (
        <a
          href={media.url}
          target="_blank"
          rel="noopener noreferrer"
          className={`my-1 flex min-h-14 min-w-56 items-center gap-3 rounded-xl px-3 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35 ${
            out
              ? "bg-brand-50/70 hover:bg-brand-50"
              : "bg-ink-50 hover:bg-ink-100"
          }`}
        >
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white text-brand-700 ring-1 ring-ink-200"
          >
            <Icon name="file" className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[0.9375rem] font-semibold text-ink-950">
              {media.filename || "File"}
            </span>
            <span className="block text-xs text-ink-600">Tap to open</span>
          </span>
          <Icon name="download" className="size-5 shrink-0 text-ink-600" />
        </a>
      );
  }
}

/** Thumbnail in the bubble; tap for a full-screen view. */
function Photo({ url }: { url: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="my-1 block overflow-hidden rounded-xl focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35"
        aria-label="View photo full screen"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed link, not optimisable */}
        <img
          src={url}
          alt="Photo from the chat"
          loading="lazy"
          className="max-h-80 w-full min-w-48 bg-ink-100 object-cover"
        />
      </button>
      <dialog
        ref={dialog}
        aria-label="Photo"
        onClick={(e) => {
          // Tapping the dark area around the photo closes it.
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
        className="lightbox m-0 h-dvh max-h-none w-screen max-w-none bg-ink-950/95 p-0 text-white backdrop:bg-transparent"
      >
        <div className="flex h-full flex-col">
          <div className="flex shrink-0 items-center justify-end gap-1 p-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-white/90 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-white/40"
            >
              <Icon name="download" className="size-[1.125rem]" />
              Open original
            </a>
            <button
              type="button"
              autoFocus
              onClick={() => dialog.current?.close()}
              aria-label="Close photo"
              className="inline-flex size-11 items-center justify-center rounded-full text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-white/40"
            >
              <Icon name="x" className="size-6" />
            </button>
          </div>
          <div
            className="flex min-h-0 flex-1 items-center justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            onClick={(e) => {
              if (e.target === e.currentTarget) dialog.current?.close();
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed link, not optimisable */}
            <img
              src={url}
              alt="Photo from the chat, full size"
              className="max-h-full max-w-full rounded-lg object-contain"
            />
          </div>
        </div>
      </dialog>
    </>
  );
}

/** WhatsApp voice notes are Ogg/Opus, which some iPhones will not play in the browser: keep a download link. */
function VoiceNote({ url }: { url: string }) {
  return (
    <div className="my-1 flex min-w-60 flex-col gap-1">
      <audio
        src={url}
        controls
        preload="metadata"
        className="h-11 w-full min-w-60"
      >
        <a href={url}>Download voice note</a>
      </audio>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 self-start rounded text-xs font-semibold text-brand-800 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35"
      >
        <Icon name="download" className="size-3.5" />
        Won’t play? Download it
      </a>
    </div>
  );
}
