"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BUSINESS_CATEGORIES,
  BUSINESS_CATEGORY_LABELS,
  LANGUAGES,
  LANGUAGE_LABELS,
  ProfileInput,
  zodFieldErrors,
  type Language,
} from "@wacommerce/shared";
import { api, focusFirstError, useApi } from "@/lib/api";
import { StepHeader } from "@/components/StepHeader";
import { StepNav } from "@/components/StepNav";
import { SaveBar } from "@/components/SaveBar";
import { Banner, Button, Field, FieldError, Icon, LoadError, LoadingBlock, describedBy, inputClass } from "@/components/ui";

type ProfileValues = {
  businessName: string;
  category: string;
  area: string;
  description: string;
  email: string;
  website: string;
  languages: Language[];
};

const EMPTY: ProfileValues = {
  businessName: "",
  category: "",
  area: "",
  description: "",
  email: "",
  website: "",
  languages: ["en"],
};

/** Sellers often type "myshop.co.za"; make it a valid URL. */
function normaliseWebsite(v: string) {
  const t = v.trim();
  return t && !/^https?:\/\//i.test(t) ? `https://${t}` : t;
}

/** Where the form is shown: the onboarding wizard, or the Business profile page after onboarding. */
export type FormVariant = "wizard" | "page";

export function ProfileForm({ variant }: { variant: FormVariant }) {
  const { data, loading, error, reload } = useApi<{ profile: Partial<ProfileValues> | null }>("/seller/profile");
  if (loading) return <LoadingBlock />;
  if (error) return <LoadError message={error.message} onRetry={reload} />;
  return <ProfileFormView initial={{ ...EMPTY, ...data?.profile }} isNew={!data?.profile} variant={variant} />;
}

function ProfileFormView({ initial, isNew, variant }: { initial: ProfileValues; isNew: boolean; variant: FormVariant }) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState<ProfileValues>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof ProfileValues>(key: K, value: ProfileValues[K]) => {
    setSaved(false);
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => {
      const rest = { ...e };
      delete rest[key];
      return rest;
    });
  };

  const toggleLanguage = (lang: Language) =>
    set("languages", form.languages.includes(lang) ? form.languages.filter((l) => l !== lang) : [...form.languages, lang]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const termsAccepted = new URLSearchParams(window.location.search).get("terms") === "accepted";
    const payload = {
      ...form,
      website: normaliseWebsite(form.website),
      ...(isNew ? { termsAccepted } : {}),
    };

    const parsed = ProfileInput.safeParse(payload);
    if (!parsed.success) {
      const fields = zodFieldErrors(parsed.error);
      setErrors(fields);
      focusFirstError(fields);
      return;
    }

    setSaving(true);
    const res = await api("/seller/profile", { method: "PUT", body: parsed.data });
    setSaving(false);
    if (res.ok) {
      if (variant === "wizard") router.push("/onboarding/products");
      else setSaved(true);
      return;
    }
    if (res.error.code === "TERMS_REQUIRED") {
      setFormError("Please go back and accept the terms first.");
      return;
    }
    if (res.error.fields) {
      setErrors(res.error.fields);
      focusFirstError(res.error.fields);
    }
    setFormError(res.error.message);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      {variant === "wizard" && (
        <StepHeader title="Tell us about your business">
          <p>Your assistant uses this to introduce your shop to customers.</p>
        </StepHeader>
      )}

      {formError && <Banner>{formError}</Banner>}

      <Field id="businessName" label="Business name" error={errors.businessName}>
        <input
          id="businessName"
          className={inputClass}
          value={form.businessName}
          onChange={(e) => set("businessName", e.target.value)}
          autoComplete="organization"
          maxLength={80}
          {...describedBy("businessName", { error: errors.businessName })}
        />
      </Field>

      <Field id="category" label="What do you sell?" error={errors.category}>
        <select
          id="category"
          className={inputClass}
          value={form.category}
          onChange={(e) => set("category", e.target.value)}
          {...describedBy("category", { error: errors.category })}
        >
          <option value="" disabled>
            Choose a category
          </option>
          {BUSINESS_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {BUSINESS_CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </Field>

      <Field id="area" label="Area" hint="Suburb and town or city, for example “Soweto, Johannesburg”." error={errors.area}>
        <input
          id="area"
          className={inputClass}
          value={form.area}
          onChange={(e) => set("area", e.target.value)}
          autoComplete="address-level2"
          maxLength={80}
          {...describedBy("area", { hint: true, error: errors.area })}
        />
      </Field>

      <Field
        id="description"
        label="Short description"
        optional
        hint="One or two sentences customers will see."
        error={errors.description}
      >
        <textarea
          id="description"
          className={`${inputClass} min-h-24`}
          value={form.description}
          onChange={(e) => set("description", e.target.value)}
          maxLength={500}
          rows={3}
          {...describedBy("description", { hint: true, error: errors.description })}
        />
        <p className="text-right text-xs tabular-nums text-ink-600">{form.description.length}/500</p>
      </Field>

      <fieldset className="flex flex-col gap-2" aria-describedby={errors.languages ? "languages-error" : undefined}>
        <legend className="mb-1 text-[0.9375rem] font-semibold text-ink-900">Languages your customers use</legend>
        <div id="languages" tabIndex={-1} className="flex flex-wrap gap-2">
          {LANGUAGES.map((lang) => {
            const on = form.languages.includes(lang);
            return (
              <label
                key={lang}
                className={`inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full border pr-4 pl-3 text-base select-none transition-colors duration-150 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-brand-600/25 ${
                  on
                    ? "border-brand-600 bg-brand-50 font-semibold text-brand-900"
                    : "border-ink-300 bg-white text-ink-800 hover:border-ink-400"
                }`}
              >
                <input type="checkbox" className="sr-only" checked={on} onChange={() => toggleLanguage(lang)} />
                {on ? (
                  <Icon key="on" name="check" className="tick-in size-[1.125rem] text-brand-700" />
                ) : (
                  <Icon key="off" name="plus" className="size-[1.125rem] text-ink-500" />
                )}
                {LANGUAGE_LABELS[lang]}
              </label>
            );
          })}
        </div>
        {errors.languages && <FieldError id="languages-error">{errors.languages}</FieldError>}
      </fieldset>

      <Field id="email" label="Email" optional error={errors.email}>
        <input
          id="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          className={inputClass}
          value={form.email}
          onChange={(e) => set("email", e.target.value)}
          {...describedBy("email", { error: errors.email })}
        />
      </Field>

      <Field id="website" label="Website or social page" optional error={errors.website}>
        <input
          id="website"
          type="url"
          inputMode="url"
          autoComplete="url"
          placeholder="facebook.com/yourshop"
          className={inputClass}
          value={form.website}
          onChange={(e) => set("website", e.target.value)}
          {...describedBy("website", { error: errors.website })}
        />
      </Field>

      {variant === "wizard" ? (
        <StepNav back="/onboarding/welcome">
          <Button type="submit" loading={saving} className="w-full sm:w-auto">
            Save and continue
          </Button>
        </StepNav>
      ) : (
        <SaveBar saving={saving} saved={saved} />
      )}
    </form>
  );
}
