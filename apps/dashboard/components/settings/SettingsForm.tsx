"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  SettingsInput,
  TONES,
  centsToRandInput,
  randToCents,
  zodFieldErrors,
  type DeliveryOption,
  type Tone,
} from "@wacommerce/shared";
import { api, focusFirstError, useApi } from "@/lib/api";
import { StepHeader } from "@/components/StepHeader";
import { StepNav } from "@/components/StepNav";
import { SaveBar } from "@/components/SaveBar";
import type { FormVariant } from "@/components/profile/ProfileForm";
import { Banner, Button, Field, FieldError, Icon, LoadError, LoadingBlock, describedBy, inputClass } from "@/components/ui";

type DeliveryRow = { name: string; fee: string; areas: string };
type SettingsValues = {
  tone: Tone;
  delivery: DeliveryRow[];
  collectionAddress: string;
  returnPolicy: string;
  openingHours: string;
  handoverRules: string;
};
type SavedSettings = Partial<Omit<SettingsValues, "delivery">> & { deliveryOptions?: DeliveryOption[] };

const TONE_INFO: Record<Tone, { label: string; sample: string }> = {
  friendly: { label: "Friendly", sample: "Hi there! 😊 Yes, we have it in size 8. Want me to put one aside for you?" },
  professional: { label: "Professional", sample: "Good day. Size 8 is in stock. Would you like to place an order?" },
  playful: { label: "Playful", sample: "Ooh, great choice! 🎉 Size 8 is waiting for you. Shall I wrap it up?" },
};

function toForm(s: SavedSettings | null): SettingsValues {
  return {
    tone: s?.tone ?? "friendly",
    delivery: (s?.deliveryOptions ?? []).map((d) => ({
      name: d.name,
      fee: centsToRandInput(d.feeCents),
      areas: d.areas.join(", "),
    })),
    collectionAddress: s?.collectionAddress ?? "",
    returnPolicy: s?.returnPolicy ?? "",
    openingHours: s?.openingHours ?? "",
    handoverRules: s?.handoverRules ?? "",
  };
}

export function SettingsForm({ variant }: { variant: FormVariant }) {
  const { data, loading, error, reload } = useApi<{ settings: SavedSettings | null }>("/seller/settings");
  if (loading) return <LoadingBlock />;
  if (error) return <LoadError message={error.message} onRetry={reload} />;
  return <SettingsFormView initial={toForm(data?.settings ?? null)} variant={variant} />;
}

function SettingsFormView({ initial, variant }: { initial: SettingsValues; variant: FormVariant }) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof SettingsValues>(key: K, value: SettingsValues[K]) => {
    setSaved(false);
    setForm((f) => ({ ...f, [key]: value }));
  };
  const setRow = (i: number, patch: Partial<DeliveryRow>) =>
    set("delivery", form.delivery.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const addRow = () => set("delivery", [...form.delivery, { name: "", fee: "", areas: "" }]);
  const removeRow = (i: number) => {
    set("delivery", form.delivery.filter((_, j) => j !== i));
    setErrors({});
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const feeErrors: Record<string, string> = {};
    const deliveryOptions = form.delivery.map((row, i) => {
      const cents = randToCents(row.fee);
      if (cents === null) feeErrors[`deliveryOptions.${i}.feeCents`] = "Enter an amount like 50 or 49.99";
      return {
        name: row.name,
        feeCents: cents ?? 0,
        areas: row.areas.split(",").map((a) => a.trim()).filter(Boolean),
      };
    });

    const parsed = SettingsInput.safeParse({
      tone: form.tone,
      deliveryOptions,
      collectionAddress: form.collectionAddress,
      returnPolicy: form.returnPolicy,
      openingHours: form.openingHours,
      handoverRules: form.handoverRules,
    });
    const fields = { ...(parsed.success ? {} : zodFieldErrors(parsed.error)), ...feeErrors };
    if (!parsed.success || Object.keys(feeErrors).length) {
      setErrors(fields);
      focusFirstError(fields);
      return;
    }

    setSaving(true);
    const res = await api("/seller/settings", { method: "PUT", body: parsed.data });
    setSaving(false);
    if (res.ok) {
      if (variant === "wizard") router.push("/onboarding/payments");
      else setSaved(true);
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
        <StepHeader title="How should your assistant talk?">
          <p>These answers help your assistant reply like you would.</p>
        </StepHeader>
      )}

      {formError && <Banner>{formError}</Banner>}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[0.9375rem] font-semibold text-ink-900">Tone</legend>
        <div id="tone" className="flex flex-col gap-2">
          {TONES.map((t) => (
            <label
              key={t}
              className="flex cursor-pointer flex-col gap-3 rounded-xl border border-ink-300 bg-white p-4 transition-colors duration-150 hover:border-ink-400 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-brand-600/25"
            >
              <span className="flex items-center gap-3">
                <input
                  type="radio"
                  name="tone"
                  value={t}
                  checked={form.tone === t}
                  onChange={() => set("tone", t)}
                  className="size-5 accent-brand-700"
                />
                <span className="text-base font-semibold">{TONE_INFO[t].label}</span>
              </span>
              {/* The sample reads like a WhatsApp reply, so sellers can hear the tone. */}
              <span className="ml-8 max-w-[34ch] self-start rounded-2xl rounded-tl-sm bg-white px-3.5 py-2.5 text-[0.9375rem] leading-snug text-ink-800 shadow-[var(--shadow-raise)] ring-1 ring-ink-200">
                {TONE_INFO[t].sample}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <section className="flex flex-col gap-3" aria-labelledby="delivery-heading">
        <div>
          <h2 id="delivery-heading" className="text-lg font-semibold text-ink-950">
            Delivery options
          </h2>
          <p className="text-sm text-ink-600">Add each way you deliver and what it costs. Leave empty if you only do collection.</p>
        </div>

        {form.delivery.map((row, i) => {
          const nameKey = `deliveryOptions.${i}.name`;
          const feeKey = `deliveryOptions.${i}.feeCents`;
          const areasKey = `deliveryOptions.${i}.areas`;
          return (
            <div key={i} className="flex flex-col gap-4 rounded-xl border border-ink-200 bg-white p-4">
              <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
                <Field id={nameKey} label="Name" error={errors[nameKey]}>
                  <input
                    id={nameKey}
                    className={inputClass}
                    placeholder="Courier, PEP Paxi, local drop-off…"
                    value={row.name}
                    onChange={(e) => setRow(i, { name: e.target.value })}
                    {...describedBy(nameKey, { error: errors[nameKey] })}
                  />
                </Field>
                <Field id={feeKey} label="Fee (R)" error={errors[feeKey]}>
                  <div className="relative">
                    <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-ink-600">R</span>
                    <input
                      id={feeKey}
                      inputMode="decimal"
                      className={`${inputClass} pl-8`}
                      placeholder="60"
                      value={row.fee}
                      onChange={(e) => setRow(i, { fee: e.target.value })}
                      {...describedBy(feeKey, { error: errors[feeKey] })}
                    />
                  </div>
                </Field>
              </div>
              <Field id={areasKey} label="Areas" optional hint="Separate with commas." error={errors[areasKey]}>
                <input
                  id={areasKey}
                  className={inputClass}
                  placeholder="Soweto, Diepkloof"
                  value={row.areas}
                  onChange={(e) => setRow(i, { areas: e.target.value })}
                  {...describedBy(areasKey, { hint: true, error: errors[areasKey] })}
                />
              </Field>
              <Button type="button" variant="ghost" onClick={() => removeRow(i)} className="self-start text-red-700 hover:bg-red-50">
                Remove
              </Button>
            </div>
          );
        })}
        {errors.deliveryOptions && <FieldError>{errors.deliveryOptions}</FieldError>}
        <Button type="button" variant="secondary" onClick={addRow} className="self-start">
          <Icon name="plus" className="size-[1.125rem]" />
          Add delivery option
        </Button>
      </section>

      <Field id="collectionAddress" label="Collection address" optional hint="Where customers can pick up orders." error={errors.collectionAddress}>
        <textarea
          id="collectionAddress"
          rows={2}
          className={inputClass}
          value={form.collectionAddress}
          onChange={(e) => set("collectionAddress", e.target.value)}
          {...describedBy("collectionAddress", { hint: true, error: errors.collectionAddress })}
        />
      </Field>

      <Field id="openingHours" label="Opening hours" optional error={errors.openingHours}>
        <input
          id="openingHours"
          className={inputClass}
          placeholder="Mon–Fri 8am–5pm, Sat 9am–1pm"
          value={form.openingHours}
          onChange={(e) => set("openingHours", e.target.value)}
          {...describedBy("openingHours", { error: errors.openingHours })}
        />
      </Field>

      <Field id="returnPolicy" label="Return policy" optional error={errors.returnPolicy}>
        <textarea
          id="returnPolicy"
          rows={3}
          className={inputClass}
          placeholder="Exchanges within 7 days with the slip. No refunds on sale items."
          value={form.returnPolicy}
          onChange={(e) => set("returnPolicy", e.target.value)}
          {...describedBy("returnPolicy", { error: errors.returnPolicy })}
        />
      </Field>

      <Field
        id="handoverRules"
        label="When should the assistant hand over to you?"
        optional
        hint="The assistant will pause and call you in for these."
        error={errors.handoverRules}
      >
        <textarea
          id="handoverRules"
          rows={3}
          className={inputClass}
          placeholder="Complaints, custom orders, orders over R2 000, or when a customer asks for a person."
          value={form.handoverRules}
          onChange={(e) => set("handoverRules", e.target.value)}
          {...describedBy("handoverRules", { hint: true, error: errors.handoverRules })}
        />
      </Field>

      {variant === "wizard" ? (
        <StepNav back="/onboarding/products">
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
