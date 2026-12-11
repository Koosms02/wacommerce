"use client";

import { useEffect, useState } from "react";
import { YocoKeyInput, zodFieldErrors } from "@wacommerce/shared";
import { api, useApi } from "@/lib/api";
import { Banner, Button, Field, Icon, LoadError, LoadingBlock, describedBy, inputClass } from "@/components/ui";

export interface PaymentsView {
  provider: "yoco";
  status: "CONNECTED";
  mode: "test" | "live";
  connectedAt: string;
}

const YOCO_KEYS_URL = "https://app.yoco.com/manage/yoco-connect/integration?name=checkout_api";

/** Connect Yoco by pasting the secret key. Shows status afterwards, never the key. */
export function PaymentsPanel({ onChange }: { onChange?: (p: PaymentsView | null) => void }) {
  const { data, loading, error, reload } = useApi<{ payments: PaymentsView | null }>("/seller/payments");
  const [saved, setSaved] = useState<PaymentsView | null>(null);
  const [replacing, setReplacing] = useState(false);

  // Report the stored status once loaded (the onboarding step needs it).
  useEffect(() => {
    if (data) onChange?.(data.payments);
  }, [data, onChange]);

  if (loading) return <LoadingBlock />;
  if (error) return <LoadError message={error.message} onRetry={reload} />;

  const payments = saved ?? data?.payments ?? null;

  if (payments && !replacing) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3 rounded-2xl border border-brand-200 bg-brand-50 p-4">
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white">
            <Icon name="check" className="size-5" />
          </span>
          <div>
            <p className="text-base font-bold text-brand-900">Yoco connected</p>
            <p className="text-sm text-brand-900">
              Since {new Date(payments.connectedAt).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" })}
            </p>
          </div>
        </div>
        {payments.mode === "test" && (
          <Banner tone="info">
            You connected a <strong>test</strong> key. Customers cannot really pay yet. When your Yoco live keys are
            available, replace it with your live secret key.
          </Banner>
        )}
        <Button variant="secondary" className="self-start" onClick={() => setReplacing(true)}>
          Replace key
        </Button>
      </div>
    );
  }

  return (
    <YocoKeyForm
      onCancel={payments ? () => setReplacing(false) : undefined}
      onSaved={(p) => {
        setSaved(p);
        setReplacing(false);
        onChange?.(p);
      }}
    />
  );
}

function YocoKeyForm({ onSaved, onCancel }: { onSaved: (p: PaymentsView) => void; onCancel?: () => void }) {
  const [key, setKey] = useState("");
  const [show, setShow] = useState(false);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = YocoKeyInput.safeParse({ secretKey: key });
    if (!parsed.success) {
      setFieldError(zodFieldErrors(parsed.error).secretKey);
      document.getElementById("secretKey")?.focus();
      return;
    }
    setSaving(true);
    const res = await api<{ payments: PaymentsView }>("/seller/payments/yoco", { method: "PUT", body: parsed.data });
    setSaving(false);
    if (res.ok) {
      setKey(""); // do not keep the key in memory longer than needed
      return onSaved(res.data.payments);
    }
    if (res.error.fields?.secretKey) {
      setFieldError(res.error.fields.secretKey);
      document.getElementById("secretKey")?.focus();
    } else {
      setFormError(res.error.message);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <section aria-labelledby="where" className="rounded-2xl border border-ink-200 bg-white p-4">
        <h2 id="where" className="font-semibold">
          Where to find your secret key
        </h2>
        <ol className="mt-2 flex list-decimal flex-col gap-2 pl-5 text-sm leading-relaxed text-ink-700">
          <li>
            In the Yoco App, open the{" "}
            <a href={YOCO_KEYS_URL} target="_blank" rel="noreferrer" className="font-semibold text-brand-800 underline">
              Checkout API integration
            </a>{" "}
            and tap <strong>How to connect</strong>.
          </li>
          <li>
            Open the <strong>Live keys</strong> tab and copy the <strong>secret key</strong> (it starts with{" "}
            <code className="rounded bg-ink-100 px-1">sk_live_</code>). Live keys appear once Yoco has verified your
            website domain. Until then you can use the <strong>Test keys</strong> tab to try things out.
          </li>
          <li>Paste it below. Do not share this key with anyone else.</li>
        </ol>
      </section>

      {formError && <Banner>{formError}</Banner>}

      <Field id="secretKey" label="Yoco secret key" hint="We keep it encrypted and never show it again." error={fieldError}>
        <div className="flex gap-2">
          <input
            id="secretKey"
            type={show ? "text" : "password"}
            className={`${inputClass} font-mono`}
            value={key}
            onChange={(e) => {
              setKey(e.target.value.trim());
              setFieldError(undefined);
            }}
            placeholder="sk_live_…"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            {...describedBy("secretKey", { hint: true, error: fieldError })}
          />
          <Button type="button" variant="secondary" className="shrink-0 px-4" onClick={() => setShow((s) => !s)} aria-pressed={show}>
            {show ? "Hide" : "Show"}
          </Button>
        </div>
      </Field>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={saving}>
          {saving ? "Checking with Yoco…" : "Connect Yoco"}
        </Button>
      </div>
    </form>
  );
}
