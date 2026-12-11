"use client";

import { useEffect, useRef, useState } from "react";
import {
  DisplayNameInput,
  WHATSAPP_VERTICALS,
  WHATSAPP_VERTICAL_LABELS,
  WhatsAppProfileInput,
  zodFieldErrors,
  type WhatsAppBusinessProfile,
  type WhatsAppView,
} from "@wacommerce/shared";
import { api, focusFirstError, useApi } from "@/lib/api";
import { FEATURE_WHATSAPP_CONNECT } from "@/lib/config";
import { prepareFile, uploadFiles } from "@/lib/upload";
import { Banner, Button, Field, Icon, LoadError, LoadingBlock, Spinner, describedBy, inputClass } from "@/components/ui";
import { EmbeddedSignup } from "./EmbeddedSignup";

const NAME_STATUS: Record<string, { label: string; tone: "ok" | "wait" | "bad" }> = {
  APPROVED: { label: "Approved", tone: "ok" },
  AVAILABLE_WITHOUT_REVIEW: { label: "Approved", tone: "ok" },
  PENDING_REVIEW: { label: "Waiting for Meta review", tone: "wait" },
  DECLINED: { label: "Not approved", tone: "bad" },
  EXPIRED: { label: "Expired, submit again", tone: "bad" },
  NONE: { label: "Not submitted", tone: "wait" },
};
const QUALITY: Record<string, { label: string; tone: "ok" | "wait" | "bad" }> = {
  GREEN: { label: "High", tone: "ok" },
  YELLOW: { label: "Medium", tone: "wait" },
  RED: { label: "Low", tone: "bad" },
};
const toneClass = { ok: "bg-brand-100 text-brand-900", wait: "bg-marigold-100 text-marigold-900", bad: "bg-red-100 text-red-900" };

function Pill({ label, tone }: { label: string; tone: "ok" | "wait" | "bad" }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${toneClass[tone]}`}>{label}</span>;
}

/** WhatsApp connection, status, display name and business profile. */
export function WhatsAppPanel({ onChange }: { onChange?: (w: WhatsAppView) => void }) {
  const { data, loading, error, reload } = useApi<{ whatsapp: WhatsAppView }>("/seller/whatsapp");
  const [view, setView] = useState<WhatsAppView | null>(null);

  useEffect(() => {
    if (data) onChange?.(data.whatsapp);
  }, [data, onChange]);

  if (loading) return <LoadingBlock />;
  if (error) return <LoadError message={error.message} onRetry={reload} />;
  const w = view ?? data!.whatsapp;

  if (!w.connected) {
    if (!FEATURE_WHATSAPP_CONNECT || !w.connectEnabled) {
      return (
        <div className="rounded-2xl border border-ink-200 bg-white p-5">
          <p className="text-base font-semibold">WhatsApp connection opens soon; you can still finish setup.</p>
          <p className="mt-1 text-sm text-ink-600">
            We will let you know when you can link your number. Everything else you set up is saved.
          </p>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-4">
        <section className="rounded-2xl border border-ink-200 bg-white p-4">
          <h2 className="font-semibold">Before you start</h2>
          <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed text-ink-700">
            <li>A Facebook account to sign in to Meta.</li>
            <li>The phone number you want customers to message. It must be able to receive an SMS or call for a code.</li>
            <li>
              If the number has two-step verification turned on in WhatsApp, turn it off first.
            </li>
          </ul>
        </section>
        <EmbeddedSignup
          onConnected={(next) => {
            onChange?.(next);
            setView(null);
            reload(); // fetch the full view, including the business profile
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <StatusCard w={w} />
      <DisplayNameForm w={w} onSaved={(next) => setView({ ...w, ...next })} />
      <BusinessProfileForm initial={w.businessProfile ?? {}} />
    </div>
  );
}

function StatusCard({ w }: { w: WhatsAppView }) {
  const name = NAME_STATUS[w.nameStatus ?? ""];
  const quality = QUALITY[w.qualityRating ?? ""] ?? { label: "Not rated yet", tone: "wait" as const };
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-brand-200 bg-brand-50 p-4">
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white">
            <Icon name="check" className="size-5" />
          </span>
        <div>
          <p className="text-base font-bold text-brand-900">WhatsApp connected</p>
          <p className="text-sm text-brand-900">{w.displayPhoneNumber}</p>
        </div>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-ink-600">Display name</dt>
        <dd className="flex flex-wrap items-center gap-2 font-semibold">
          {w.displayName ?? "—"} {name && <Pill {...name} />}
        </dd>
        <dt className="text-ink-600">Message quality</dt>
        <dd>
          <Pill {...quality} />
        </dd>
      </dl>
      {w.stale && <Banner tone="info">We could not reach WhatsApp just now, so this may be out of date.</Banner>}
    </section>
  );
}

function DisplayNameForm({ w, onSaved }: { w: WhatsAppView; onSaved: (w: WhatsAppView) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const pending = w.pendingDisplayName ? NAME_STATUS[w.pendingNameStatus ?? "PENDING_REVIEW"] : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = DisplayNameInput.safeParse({ displayName: name });
    if (!parsed.success) {
      setError(zodFieldErrors(parsed.error).displayName);
      return document.getElementById("displayName")?.focus();
    }
    setSaving(true);
    const res = await api<{ whatsapp: WhatsAppView }>("/seller/whatsapp/display-name", { method: "POST", body: parsed.data });
    setSaving(false);
    if (res.ok) {
      setName("");
      return onSaved(res.data.whatsapp);
    }
    if (res.error.fields?.displayName) setError(res.error.fields.displayName);
    else setFormError(res.error.message);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-2xl border border-ink-200 bg-white p-4">
      <div>
        <h2 className="text-lg font-bold">Display name</h2>
        <p className="text-sm text-ink-600">
          The name customers see on WhatsApp. Meta reviews every change, which can take a few days. It should match your
          business name.
        </p>
      </div>
      {pending && (
        <Banner tone="info">
          New name <strong>{w.pendingDisplayName}</strong>: {pending.label.toLowerCase()}.
        </Banner>
      )}
      {formError && <Banner>{formError}</Banner>}
      <Field id="displayName" label="New display name" error={error}>
        <input
          id="displayName"
          className={inputClass}
          value={name}
          maxLength={100}
          placeholder={w.displayName}
          onChange={(e) => {
            setName(e.target.value);
            setError(undefined);
          }}
          {...describedBy("displayName", { error })}
        />
      </Field>
      <Button type="submit" variant="secondary" loading={saving} className="self-start">
        Submit for review
      </Button>
    </form>
  );
}

type ProfileForm = {
  about: string;
  description: string;
  address: string;
  email: string;
  website1: string;
  website2: string;
  vertical: string;
};

function BusinessProfileForm({ initial }: { initial: WhatsAppBusinessProfile }) {
  const [form, setForm] = useState<ProfileForm>({
    about: initial.about ?? "",
    description: initial.description ?? "",
    address: initial.address ?? "",
    email: initial.email ?? "",
    website1: initial.websites?.[0] ?? "",
    website2: initial.websites?.[1] ?? "",
    vertical: initial.vertical && (WHATSAPP_VERTICALS as readonly string[]).includes(initial.vertical) ? initial.vertical : "",
  });
  const [photo, setPhoto] = useState<{ key?: string; url?: string; busy?: boolean }>({ url: initial.profilePictureUrl });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = (k: keyof ProfileForm, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: "" }));
  };
  const withScheme = (v: string) => (v.trim() && !/^https?:\/\//i.test(v.trim()) ? `https://${v.trim()}` : v.trim());

  async function pickPhoto(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setPhoto((p) => ({ ...p, busy: true }));
    try {
      const prepared = await prepareFile(file);
      if (prepared.contentType !== "image/jpeg" && prepared.contentType !== "image/png") {
        throw new Error("Use a JPG or PNG photo.");
      }
      const [key] = await uploadFiles([prepared]);
      setPhoto({ key, url: URL.createObjectURL(prepared.blob) });
    } catch (e) {
      setPhoto((p) => ({ ...p, busy: false }));
      setErrors((x) => ({ ...x, profilePhotoKey: e instanceof Error ? e.message : "Upload failed" }));
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    const websites = [form.website1, form.website2].map(withScheme).filter(Boolean);
    const payload = {
      about: form.about,
      description: form.description,
      address: form.address,
      email: form.email,
      websites,
      vertical: form.vertical || undefined,
      profilePhotoKey: photo.key,
    };
    const parsed = WhatsAppProfileInput.safeParse(payload);
    if (!parsed.success) {
      const f = zodFieldErrors(parsed.error);
      setErrors(f);
      return focusFirstError(f);
    }
    setSaving(true);
    const res = await api<{ businessProfile: WhatsAppBusinessProfile }>("/seller/whatsapp/profile", { method: "PUT", body: parsed.data });
    setSaving(false);
    if (res.ok) {
      setPhoto({ url: res.data.businessProfile.profilePictureUrl ?? photo.url });
      return setBanner({ tone: "success", text: "Your WhatsApp profile is updated." });
    }
    if (res.error.fields) setErrors(res.error.fields);
    setBanner({ tone: "error", text: res.error.message });
  }

  const text = (id: keyof ProfileForm, label: string, max: number, hint?: string, rows?: number) => (
    <Field id={id} label={label} optional hint={hint} error={errors[id]}>
      {rows ? (
        <textarea
          id={id}
          rows={rows}
          maxLength={max}
          className={inputClass}
          value={form[id]}
          onChange={(e) => set(id, e.target.value)}
          {...describedBy(id, { hint: Boolean(hint), error: errors[id] })}
        />
      ) : (
        <input
          id={id}
          maxLength={max}
          className={inputClass}
          value={form[id]}
          onChange={(e) => set(id, e.target.value)}
          {...describedBy(id, { hint: Boolean(hint), error: errors[id] })}
        />
      )}
      <p className="text-right text-xs text-ink-600">
        {form[id].length}/{max}
      </p>
    </Field>
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5 rounded-2xl border border-ink-200 bg-white p-4">
      <div>
        <h2 className="text-lg font-bold">WhatsApp business profile</h2>
        <p className="text-sm text-ink-600">Customers see this when they tap your name in WhatsApp.</p>
      </div>
      {banner && <Banner tone={banner.tone}>{banner.text}</Banner>}

      <div className="flex items-center gap-4">
        <div className="size-20 shrink-0 overflow-hidden rounded-full bg-ink-100 ring-1 ring-ink-200">
          {photo.url && (
            // eslint-disable-next-line @next/next/no-img-element -- Meta CDN / blob URL
            <img src={photo.url} alt="" className="size-full object-cover" />
          )}
        </div>
        <div className="flex flex-col gap-1">
          <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()} disabled={photo.busy}>
            {photo.busy ? <Spinner /> : null}
            {photo.url ? "Change photo" : "Add profile photo"}
          </Button>
          <p className="text-xs text-ink-600">Square JPG or PNG works best, like your logo.</p>
        </div>
        <input
          id="profilePhotoKey"
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => pickPhoto(e.target.files)}
        />
      </div>
      {errors.profilePhotoKey && <p className="text-sm font-medium text-red-700">{errors.profilePhotoKey}</p>}

      {text("about", "About", 139, "A short line under your name, like “Fresh cakes daily in Soweto”.")}
      {text("description", "Description", 512, undefined, 3)}
      {text("address", "Address", 256, undefined, 2)}
      <Field id="email" label="Email" optional error={errors.email}>
        <input
          id="email"
          type="email"
          inputMode="email"
          className={inputClass}
          value={form.email}
          onChange={(e) => set("email", e.target.value)}
          {...describedBy("email", { error: errors.email })}
        />
      </Field>
      <Field id="websites.0" label="Websites" optional hint="Up to two." error={errors["websites.0"] ?? errors.websites}>
        <div className="flex flex-col gap-2">
          <input
            id="websites.0"
            inputMode="url"
            className={inputClass}
            placeholder="yourshop.co.za"
            value={form.website1}
            onChange={(e) => set("website1", e.target.value)}
            {...describedBy("websites.0", { hint: true, error: errors["websites.0"] })}
          />
          <input
            id="websites.1"
            inputMode="url"
            aria-label="Second website"
            className={inputClass}
            placeholder="facebook.com/yourshop"
            value={form.website2}
            onChange={(e) => set("website2", e.target.value)}
            {...describedBy("websites.1", { error: errors["websites.1"] })}
          />
          {errors["websites.1"] && <p className="text-sm font-medium text-red-700">{errors["websites.1"]}</p>}
        </div>
      </Field>
      <Field id="vertical" label="Business type" optional error={errors.vertical}>
        <select
          id="vertical"
          className={inputClass}
          value={form.vertical}
          onChange={(e) => set("vertical", e.target.value)}
          {...describedBy("vertical", { error: errors.vertical })}
        >
          <option value="">Choose a type</option>
          {WHATSAPP_VERTICALS.map((v) => (
            <option key={v} value={v}>
              {WHATSAPP_VERTICAL_LABELS[v]}
            </option>
          ))}
        </select>
      </Field>

      <Button type="submit" loading={saving} className="self-start">
        Save profile
      </Button>
    </form>
  );
}
