"use client";

import { useRef, useState } from "react";
import { MAX_UPLOAD_FILES } from "@wacommerce/shared";
import { prepareFile, uploadFiles } from "@/lib/upload";
import { Button, Field, FieldError, Icon, Spinner, describedBy, inputClass } from "@/components/ui";
import type { ProductFormState } from "./productForm";

interface Props {
  /** Prefix for ids and error keys, e.g. "products.2." in the import review. */
  prefix?: string;
  value: ProductFormState;
  onChange: (next: ProductFormState) => void;
  errors: Record<string, string>;
}

/** The fields of one product. Used by manual add/edit and the AI draft review. */
export function ProductFields({ prefix = "", value, onChange, errors }: Props) {
  const id = (name: string) => `${prefix}${name}`;
  const err = (name: string) => errors[id(name)];
  const set = <K extends keyof ProductFormState>(k: K, v: ProductFormState[K]) => onChange({ ...value, [k]: v });

  return (
    <div className="flex flex-col gap-5">
      <Field id={id("name")} label="Product name" error={err("name")}>
        <input
          id={id("name")}
          className={inputClass}
          value={value.name}
          onChange={(e) => set("name", e.target.value)}
          maxLength={120}
          {...describedBy(id("name"), { error: err("name") })}
        />
      </Field>

      <Field id={id("priceCents")} label="Price" error={err("priceCents")}>
        <RandInput
          id={id("priceCents")}
          value={value.price}
          onChange={(v) => set("price", v)}
          error={err("priceCents")}
          placeholder="49.99"
        />
      </Field>

      <Field id={id("description")} label="Description" optional error={err("description")}>
        <textarea
          id={id("description")}
          rows={2}
          className={inputClass}
          value={value.description}
          onChange={(e) => set("description", e.target.value)}
          maxLength={1000}
          {...describedBy(id("description"), { error: err("description") })}
        />
      </Field>

      <VariantsEditor prefix={prefix} value={value.variants} onChange={(v) => set("variants", v)} errors={errors} />

      <div className="flex flex-col gap-2">
        <label className="flex min-h-12 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            className="size-5 accent-brand-700"
            checked={value.trackStock}
            onChange={(e) => onChange({ ...value, trackStock: e.target.checked, stock: e.target.checked ? value.stock : "" })}
          />
          <span className="text-base">I want to track how many I have</span>
        </label>
        {value.trackStock && (
          <Field id={id("stock")} label="Number in stock" error={err("stock")}>
            <input
              id={id("stock")}
              inputMode="numeric"
              className={`${inputClass} max-w-40`}
              value={value.stock}
              onChange={(e) => set("stock", e.target.value)}
              {...describedBy(id("stock"), { error: err("stock") })}
            />
          </Field>
        )}
      </div>

      <PhotosField prefix={prefix} value={value.photos} onChange={(p) => set("photos", p)} errors={errors} />
    </div>
  );
}

export function RandInput({
  id,
  value,
  onChange,
  error,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  placeholder?: string;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-ink-600">R</span>
      <input
        id={id}
        inputMode="decimal"
        className={`${inputClass} pl-8`}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        {...describedBy(id, { error })}
      />
    </div>
  );
}

function VariantsEditor({
  prefix,
  value,
  onChange,
  errors,
}: {
  prefix: string;
  value: ProductFormState["variants"];
  onChange: (v: ProductFormState["variants"]) => void;
  errors: Record<string, string>;
}) {
  const setRow = (i: number, patch: Partial<ProductFormState["variants"][number]>) =>
    onChange(value.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-[0.9375rem] font-semibold text-ink-900">
        Options <span className="font-normal text-ink-600">(optional)</span>
      </legend>
      <p className="-mt-1 text-sm text-ink-600">Sizes, colours or flavours. Add a price only if it differs.</p>
      {value.map((row, i) => {
        const nameId = `${prefix}variants.${i}.name`;
        const priceId = `${prefix}variants.${i}.priceCents`;
        return (
          <div key={i} className="flex flex-col gap-1">
            <div className="flex items-start gap-2">
              <input
                id={nameId}
                aria-label={`Option ${i + 1} name`}
                className={`${inputClass} flex-1`}
                placeholder="Large"
                value={row.name}
                onChange={(e) => setRow(i, { name: e.target.value })}
                {...describedBy(nameId, { error: errors[nameId] })}
              />
              <div className="w-32 shrink-0">
                <RandInput
                  id={priceId}
                  value={row.price}
                  onChange={(v) => setRow(i, { price: v })}
                  error={errors[priceId]}
                  placeholder="same"
                />
              </div>
              <button
                type="button"
                onClick={() => onChange(value.filter((_, j) => j !== i))}
                aria-label={`Remove option ${i + 1}`}
                className="flex size-12 shrink-0 items-center justify-center rounded-xl text-ink-600 transition-colors hover:bg-ink-100 hover:text-ink-900"
              >
                <Icon name="x" className="size-5" />
              </button>
            </div>
            {errors[nameId] && <FieldError id={`${nameId}-error`}>{errors[nameId]}</FieldError>}
            {errors[priceId] && <FieldError id={`${priceId}-error`}>{errors[priceId]}</FieldError>}
          </div>
        );
      })}
      <Button type="button" variant="ghost" className="self-start" onClick={() => onChange([...value, { name: "", price: "" }])}>
        <Icon name="plus" className="size-[1.125rem]" />
        Add option
      </Button>
    </fieldset>
  );
}

function PhotosField({
  prefix,
  value,
  onChange,
  errors,
}: {
  prefix: string;
  value: ProductFormState["photos"];
  onChange: (p: ProductFormState["photos"]) => void;
  errors: Record<string, string>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyError = Object.entries(errors).find(([k]) => k.startsWith(`${prefix}imageKeys`))?.[1];

  async function add(list: FileList | null) {
    if (!list?.length) return;
    setError(null);
    const room = MAX_UPLOAD_FILES - value.length;
    const files = Array.from(list).slice(0, room);
    setBusy(true);
    try {
      const prepared = await Promise.all(files.map(prepareFile));
      const keys = await uploadFiles(prepared);
      onChange([...value, ...keys.map((key, i) => ({ key, url: URL.createObjectURL(prepared[i].blob) }))]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed. Please try again.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[0.9375rem] font-semibold text-ink-900">
        Photos <span className="font-normal text-ink-600">(optional)</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {value.map((p, i) => (
          <div key={p.key} className="relative size-20 overflow-hidden rounded-xl border border-ink-200 bg-ink-100">
            {p.url && (
              // eslint-disable-next-line @next/next/no-img-element -- short-lived presigned/blob URLs
              <img src={p.url} alt="" className="size-full object-cover" />
            )}
            <button
              type="button"
              onClick={() => onChange(value.filter((_, j) => j !== i))}
              aria-label={`Remove photo ${i + 1}`}
              className="absolute top-1 right-1 flex size-8 items-center justify-center rounded-full bg-ink-950/70 text-white backdrop-blur-sm transition-colors hover:bg-ink-950/85"
            >
              <Icon name="x" className="size-4" />
            </button>
          </div>
        ))}
        {value.length < MAX_UPLOAD_FILES && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="flex size-20 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-ink-300 text-sm text-ink-600 hover:border-brand-600 hover:text-brand-800"
          >
            {busy ? <Spinner className="size-5" /> : <span className="text-2xl leading-none">+</span>}
            <span>{busy ? "Uploading" : "Add"}</span>
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => add(e.target.files)}
      />
      {(error || keyError) && <FieldError>{error ?? keyError}</FieldError>}
    </div>
  );
}
