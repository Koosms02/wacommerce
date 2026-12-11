import type { ButtonHTMLAttributes, ReactNode } from "react";

/*
 * Shared form and feedback vocabulary. Every screen uses these, so a button or a field
 * looks and behaves the same everywhere (see PRODUCT.md: "Earn trust through finish").
 */

export const inputClass =
  "block w-full min-h-12 rounded-xl border border-ink-300 bg-white px-4 py-3 text-base text-ink-900 " +
  "shadow-[inset_0_1px_1px_oklch(0.225_0.015_160/0.04)] transition-[border-color,box-shadow] duration-150 " +
  "placeholder:text-ink-500 hover:border-ink-400 " +
  "focus:border-brand-600 focus:outline-none focus:ring-[3px] focus:ring-brand-600/20 " +
  "disabled:cursor-not-allowed disabled:bg-ink-100 disabled:text-ink-500 " +
  "aria-[invalid=true]:border-red-600 aria-[invalid=true]:ring-red-600/15";

export type ButtonVariant = "primary" | "secondary" | "ghost";

const BUTTON_BASE =
  "inline-flex min-h-12 select-none items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-semibold " +
  "transition-[background-color,border-color,color,transform,box-shadow] duration-150 ease-out active:scale-[0.98] " +
  "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35 focus-visible:ring-offset-2 focus-visible:ring-offset-ink-50 " +
  "disabled:cursor-not-allowed disabled:active:scale-100";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-brand-700 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_1px_2px_oklch(0.225_0.015_160/0.2)] " +
    "hover:bg-brand-800 active:bg-brand-900 disabled:bg-ink-300 disabled:text-ink-600 disabled:shadow-none",
  secondary:
    "border border-ink-300 bg-white text-ink-900 hover:border-ink-400 hover:bg-ink-50 active:bg-ink-100 " +
    "disabled:text-ink-500",
  ghost:
    "text-brand-800 hover:bg-brand-50 active:bg-brand-100 disabled:text-ink-500",
};

/** Classes for anything that should look like a button, including links. */
export function buttonClass(
  variant: ButtonVariant = "primary",
  className = "",
) {
  return `${BUTTON_BASE} ${BUTTON_VARIANTS[variant]} ${className}`;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  loading?: boolean;
};

export function Button({
  variant = "primary",
  loading,
  disabled,
  className = "",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, className)}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner({ className = "size-4" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block animate-spin rounded-full border-2 border-current border-r-transparent ${className}`}
    />
  );
}

interface FieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  children: ReactNode;
}

/** Label, optional hint, the control, and its error message right below it. */
export function Field({
  id,
  label,
  hint,
  error,
  optional,
  children,
}: FieldProps) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-0.5">
        <label
          htmlFor={id}
          className="text-[0.9375rem] font-semibold text-ink-900"
        >
          {label}
          {optional && (
            <span className="ml-1.5 text-sm font-normal text-ink-600">
              optional
            </span>
          )}
        </label>
        {hint && (
          <p id={`${id}-hint`} className="text-sm leading-snug text-ink-600">
            {hint}
          </p>
        )}
      </div>
      {children}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}

export function FieldError({
  id,
  children,
}: {
  id?: string;
  children: ReactNode;
}) {
  return (
    <p
      id={id}
      role="alert"
      className="flex items-start gap-1.5 text-sm font-medium text-red-700"
    >
      <Icon name="alert" className="mt-px size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** aria props that link a control to its hint and error. */
export function describedBy(
  id: string,
  opts: { hint?: boolean; error?: string },
) {
  const ids = [opts.hint && `${id}-hint`, opts.error && `${id}-error`]
    .filter(Boolean)
    .join(" ");
  return {
    "aria-invalid": opts.error ? true : undefined,
    "aria-describedby": ids || undefined,
  };
}

type Tone = "error" | "info" | "success" | "note";

const BANNER_TONES: Record<
  Tone,
  { box: string; icon: string; name: IconName }
> = {
  error: {
    box: "bg-red-50 text-red-900 ring-red-200",
    icon: "text-red-700",
    name: "alert",
  },
  info: {
    box: "bg-white text-ink-800 ring-ink-200",
    icon: "text-ink-600",
    name: "info",
  },
  success: {
    box: "bg-brand-50 text-brand-950 ring-brand-200",
    icon: "text-brand-700",
    name: "check",
  },
  note: {
    box: "bg-marigold-50 text-marigold-950 ring-marigold-200",
    icon: "text-marigold-700",
    name: "info",
  },
};

export function Banner({
  tone = "error",
  children,
}: {
  tone?: Tone;
  children: ReactNode;
}) {
  const t = BANNER_TONES[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex items-start gap-3 rounded-xl px-4 py-3 text-base leading-snug ring-1 ring-inset ${t.box}`}
    >
      <Icon name={t.name} className={`mt-0.5 size-5 shrink-0 ${t.icon}`} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Skeleton of a step (title, text, two fields) while data loads. The label is read to screen readers. */
export function LoadingBlock({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-6 py-2">
      <span className="sr-only">{label}</span>
      <div aria-hidden className="flex flex-col gap-3">
        <div className="skeleton h-8 w-3/4" />
        <div className="skeleton h-4 w-full" />
        <div className="skeleton h-4 w-2/3" />
      </div>
      {[0, 1].map((i) => (
        <div key={i} aria-hidden className="flex flex-col gap-2">
          <div className="skeleton h-4 w-28" />
          <div className="skeleton h-12 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}

export function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <Banner>{message}</Banner>
      <Button variant="secondary" onClick={onRetry} className="self-start">
        Try again
      </Button>
    </div>
  );
}

/* ---------- Icons: one consistent 20px, 1.75 stroke set ---------- */

export type IconName =
  | "alert"
  | "info"
  | "check"
  | "plus"
  | "x"
  | "camera"
  | "pencil"
  | "box"
  | "arrow-left"
  | "arrow-right"
  | "lock"
  | "sparkle"
  | "store"
  | "card"
  | "chat"
  | "chats"
  | "receipt"
  | "logout"
  | "file"
  | "download"
  | "mic"
  | "hand"
  | "video"
  | "list"
  | "pointer";

const ICON_PATHS: Record<IconName, ReactNode> = {
  alert: (
    <>
      <circle cx="10" cy="10" r="7.25" />
      <path d="M10 6.5v4M10 13.5h.01" />
    </>
  ),
  info: (
    <>
      <circle cx="10" cy="10" r="7.25" />
      <path d="M10 9v4.5M10 6.5h.01" />
    </>
  ),
  check: <path d="m5 10.5 3.2 3L15 6.5" />,
  plus: <path d="M10 4.5v11M4.5 10h11" />,
  x: <path d="m5.5 5.5 9 9m0-9-9 9" />,
  camera: (
    <>
      <path d="M3.25 7.25A1.5 1.5 0 0 1 4.75 5.75h1.6l1.15-1.75h5l1.15 1.75h1.6a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5H4.75a1.5 1.5 0 0 1-1.5-1.5Z" />
      <circle cx="10" cy="10.75" r="2.75" />
    </>
  ),
  pencil: (
    <path d="M12.5 4.5 15.5 7.5M4 16l.75-3.25L12.5 5l2.5 2.5-7.75 7.75Z" />
  ),
  box: (
    <>
      <path d="M3.5 6.5 10 3.25l6.5 3.25v7L10 16.75 3.5 13.5Z" />
      <path d="M3.5 6.5 10 9.75l6.5-3.25M10 9.75v7" />
    </>
  ),
  "arrow-left": <path d="M16 10H4m5-5-5 5 5 5" />,
  "arrow-right": <path d="M4 10h12m-5-5 5 5-5 5" />,
  lock: (
    <>
      <rect x="4.25" y="8.75" width="11.5" height="8" rx="2" />
      <path d="M7 8.75V6.5a3 3 0 0 1 6 0v2.25" />
    </>
  ),
  sparkle: (
    <path d="M10 3v3M10 14v3M3 10h3M14 10h3M5.5 5.5l1.8 1.8M12.7 12.7l1.8 1.8M14.5 5.5l-1.8 1.8M7.3 12.7l-1.8 1.8" />
  ),
  store: (
    <>
      <path d="M3.5 8.25V16.5h13V8.25" />
      <path d="M2.75 8 4.5 3.5h11L17.25 8a2.4 2.4 0 0 1-4.6.9 2.4 2.4 0 0 1-5.3 0A2.4 2.4 0 0 1 2.75 8Z" />
      <path d="M8 16.5v-4h4v4" />
    </>
  ),
  card: (
    <>
      <rect x="2.75" y="4.75" width="14.5" height="10.5" rx="2" />
      <path d="M2.75 8.25h14.5M6 12.25h2.5" />
    </>
  ),
  chat: (
    <path d="M10 3.25c3.85 0 6.75 2.65 6.75 6.25S13.85 15.75 10 15.75c-.9 0-1.75-.15-2.55-.45L3.75 16.5l1-3.2A5.9 5.9 0 0 1 3.25 9.5c0-3.6 2.9-6.25 6.75-6.25Z" />
  ),
  chats: (
    <>
      <path d="M8 3.75c3.05 0 5.25 2 5.25 4.6s-2.2 4.6-5.25 4.6c-.7 0-1.35-.1-1.95-.3L3.25 13.6l.8-2.4a4.4 4.4 0 0 1-1.3-2.85C2.75 5.75 4.95 3.75 8 3.75Z" />
      <path d="M14.9 7.6a4.2 4.2 0 0 1 2.35 3.75 4 4 0 0 1-1.1 2.65l.6 2.25-2.5-.95c-.55.15-1.1.2-1.7.2a5.3 5.3 0 0 1-3.65-1.4" />
    </>
  ),
  receipt: (
    <>
      <path d="M5 2.75h10v14.5l-2-1.25-1.75 1.25L9.5 16l-1.75 1.25L6 16l-1 1.25Z" />
      <path d="M7.75 6.75h4.5M7.75 9.75h4.5M7.75 12.75h2.5" />
    </>
  ),
  logout: (
    <path d="M8 16.25H5.25a1.5 1.5 0 0 1-1.5-1.5v-9.5a1.5 1.5 0 0 1 1.5-1.5H8M12.5 13.5 16 10l-3.5-3.5M16 10H8" />
  ),
  file: (
    <>
      <path d="M11.25 2.75H6a1.5 1.5 0 0 0-1.5 1.5v11.5a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5V7Z" />
      <path d="M11.25 2.75V7h4.25M7.5 10.75h5M7.5 13.5h3" />
    </>
  ),
  download: <path d="M10 3.5v9m-3.75-3.75L10 12.5l3.75-3.75M4 16.25h12" />,
  mic: (
    <>
      <rect x="7.25" y="2.75" width="5.5" height="9" rx="2.75" />
      <path d="M4.75 9.5a5.25 5.25 0 0 0 10.5 0M10 14.75v2.5" />
    </>
  ),
  hand: (
    <path d="M7 10.5V4.75a1.25 1.25 0 0 1 2.5 0V9.5m0-.5V3.75a1.25 1.25 0 0 1 2.5 0V9.5m0-4.25a1.25 1.25 0 0 1 2.5 0V11.5a5.5 5.5 0 0 1-5.5 5.5h-.4a5 5 0 0 1-4-2l-2.4-3.2a1.3 1.3 0 0 1 2-1.65L7 12" />
  ),
  list: (
    <path d="M7.5 5.5h8.75M7.5 10h8.75M7.5 14.5h8.75M3.75 5.5h.01M3.75 10h.01M3.75 14.5h.01" />
  ),
  pointer: (
    <path d="M8.5 9.5V4.25a1.25 1.25 0 0 1 2.5 0v5.5l3.6.7a1.75 1.75 0 0 1 1.4 1.95l-.55 3.85a1.5 1.5 0 0 1-1.5 1.3H9.6a1.5 1.5 0 0 1-1.2-.6L5.2 12.7a1.25 1.25 0 0 1 1.9-1.6l1.4 1.4" />
  ),
  video: (
    <>
      <rect x="2.75" y="5.25" width="10.5" height="9.5" rx="2" />
      <path d="m13.25 8.75 4-2.25v7l-4-2.25" />
    </>
  ),
};

export function Icon({
  name,
  className = "size-5",
}: {
  name: IconName;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      {ICON_PATHS[name]}
    </svg>
  );
}

/** The product mark: a chat bubble holding a shopping bag. */
export function BrandMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <path
        d="M16 2.5c7.5 0 13.5 5.7 13.5 12.8S23.5 28 16 28c-1.9 0-3.7-.4-5.3-1L4 29l1.8-5.7A12.5 12.5 0 0 1 2.5 15.3C2.5 8.2 8.5 2.5 16 2.5Z"
        fill="#17633b"
      />
      <path
        d="M10 12.5h12l-1.3 7.2a1.5 1.5 0 0 1-1.5 1.3h-6.4a1.5 1.5 0 0 1-1.5-1.3L10 12.5Zm3-1.5a3 3 0 0 1 6 0"
        fill="none"
        stroke="#f2b544"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
