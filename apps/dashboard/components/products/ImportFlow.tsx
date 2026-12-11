"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_UPLOAD_FILES, type ImportView, type ProductView } from "@wacommerce/shared";
import { api, focusFirstError } from "@/lib/api";
import { checkFiles, formatBytes, prepareFile, uploadFiles, type PreparedFile } from "@/lib/upload";
import { Banner, Button, Icon, Spinner } from "@/components/ui";
import { ProductFields } from "./ProductFields";
import { toFormState, toProductInput, type ProductFormState } from "./productForm";

const POLL_MS = 2000;
const GIVE_UP_MS = 120_000;

type Phase =
  | { k: "pick" }
  | { k: "uploading"; progress: number[] }
  | { k: "reading" }
  | { k: "review"; importId: string; drafts: ProductFormState[] }
  | { k: "failed"; message: string };

/** Upload photos or a price list, let the AI read them, then review and save. */
export function ImportFlow({ onDone, onCancel }: { onDone: (saved: ProductView[]) => void; onCancel: () => void }) {
  const [phase, setPhase] = useState<Phase>({ k: "pick" });
  const [files, setFiles] = useState<PreparedFile[]>([]);
  const [pickError, setPickError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const alive = useRef(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function addFiles(list: FileList | null) {
    if (!list?.length) return;
    setPickError(null);
    setPreparing(true);
    try {
      const prepared = await Promise.all(Array.from(list).map(prepareFile));
      const next = [...files, ...prepared];
      setPickError(checkFiles(next));
      setFiles(next.slice(0, MAX_UPLOAD_FILES));
    } catch (e) {
      setPickError(e instanceof Error ? e.message : "Could not open that file.");
    } finally {
      setPreparing(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function start() {
    const problem = checkFiles(files);
    if (problem || files.length === 0) return setPickError(problem ?? "Choose at least one file.");

    setPhase({ k: "uploading", progress: files.map(() => 0) });
    let keys: string[];
    try {
      keys = await uploadFiles(files, (progress) => alive.current && setPhase({ k: "uploading", progress }));
    } catch (e) {
      return setPhase({ k: "failed", message: e instanceof Error ? e.message : "Upload failed." });
    }

    setPhase({ k: "reading" });
    const created = await api<{ importId: string }>("/products/imports", { method: "POST", body: { sourceKeys: keys } });
    if (!created.ok) return setPhase({ k: "failed", message: created.error.message });

    const importId = created.data.importId;
    const started = Date.now();
    while (alive.current) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      if (!alive.current) return;
      const res = await api<ImportView>(`/products/imports/${importId}`);
      if (!res.ok) {
        if (res.status === 0) continue; // brief network blip: keep polling
        return setPhase({ k: "failed", message: res.error.message });
      }
      if (res.data.status === "DONE") {
        return setPhase({ k: "review", importId, drafts: res.data.draftProducts.map(toFormState) });
      }
      if (res.data.status === "FAILED") {
        return setPhase({ k: "failed", message: res.data.error ?? "We could not read your files." });
      }
      if (Date.now() - started > GIVE_UP_MS) {
        return setPhase({ k: "failed", message: "This is taking too long. Please try again with fewer files." });
      }
    }
  }

  if (phase.k === "uploading") {
    const total = phase.progress.reduce((a, b) => a + b, 0) / Math.max(1, phase.progress.length);
    return (
      <Working title="Uploading your files…" detail={`${Math.round(total * 100)}%`}>
        <div className="h-2 w-full overflow-hidden rounded-full bg-ink-200">
          <div className="h-full bg-brand-600 transition-[width]" style={{ width: `${total * 100}%` }} />
        </div>
      </Working>
    );
  }
  if (phase.k === "reading") {
    return <Working title="Reading your products…" detail="This usually takes under a minute. Keep this page open." />;
  }
  if (phase.k === "failed") {
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-ink-200 bg-white p-4">
        <Banner>{phase.message}</Banner>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setPhase({ k: "pick" })}>Try again</Button>
          <Button variant="secondary" onClick={onCancel}>
            Add products manually
          </Button>
        </div>
      </div>
    );
  }
  if (phase.k === "review") {
    return <DraftReview importId={phase.importId} initial={phase.drafts} onDone={onDone} onCancel={onCancel} />;
  }

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-ink-200 bg-white p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-bold">Upload photos or a price list</h2>
        <p className="text-sm text-ink-600">
          Photos of your products, a menu, a price list or a PDF catalogue. Up to {MAX_UPLOAD_FILES} files.
          Clear photos with visible prices work best.
        </p>
      </div>

      {files.length > 0 && (
        <ul className="flex flex-col gap-1">
          {files.map((f, i) => (
            <li key={i} className="flex min-h-12 items-center gap-3 rounded-lg bg-ink-50 px-3">
              <span aria-hidden>{f.contentType === "application/pdf" ? "📄" : "🖼️"}</span>
              <span className="min-w-0 flex-1 truncate text-sm">{f.name}</span>
              <span className="text-xs text-ink-600">{formatBytes(f.blob.size)}</span>
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                onClick={() => {
                  const next = files.filter((_, j) => j !== i);
                  setFiles(next);
                  setPickError(checkFiles(next));
                }}
                className="flex size-11 items-center justify-center rounded-lg text-ink-600 transition-colors hover:bg-ink-200 hover:text-ink-900"
              >
                <Icon name="x" className="size-5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => addFiles(e.target.files)}
      />
      <Button
        type="button"
        variant="secondary"
        loading={preparing}
        disabled={files.length >= MAX_UPLOAD_FILES}
        onClick={() => inputRef.current?.click()}
      >
        {files.length ? "Add more files" : "Choose photos or files"}
      </Button>

      {pickError && <Banner>{pickError}</Banner>}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" onClick={start} disabled={files.length === 0 || preparing}>
          Read my products
        </Button>
      </div>
    </div>
  );
}

function Working({ title, detail, children }: { title: string; detail: string; children?: React.ReactNode }) {
  return (
    <div role="status" className="flex flex-col gap-3 rounded-2xl border border-ink-200 bg-white p-5">
      <div className="flex items-center gap-3">
        <Spinner className="size-5 text-brand-700" />
        <p className="font-semibold">{title}</p>
      </div>
      <p className="text-sm text-ink-600">{detail}</p>
      {children}
    </div>
  );
}

function DraftReview({
  importId,
  initial,
  onDone,
  onCancel,
}: {
  importId: string;
  initial: ProductFormState[];
  onDone: (saved: ProductView[]) => void;
  onCancel: () => void;
}) {
  const [drafts, setDrafts] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const missingPrices = drafts.filter((d) => !d.price.trim()).length;

  if (initial.length === 0) {
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-ink-200 bg-white p-4">
        <Banner tone="info">We could not find any products in these files. Try clearer photos, or add products manually.</Banner>
        <Button variant="secondary" onClick={onCancel}>
          Add products manually
        </Button>
      </div>
    );
  }

  async function save() {
    setFormError(null);
    const all: Record<string, string> = {};
    const inputs = drafts.map((d, i) => {
      const { input, errors: e } = toProductInput(d, `products.${i}.`);
      Object.assign(all, e);
      return input;
    });
    if (Object.keys(all).length) {
      setErrors(all);
      setFormError("Some products need a fix before saving. Check the highlighted fields.");
      focusFirstError(all);
      return;
    }
    setSaving(true);
    const res = await api<{ products: ProductView[] }>(`/products/imports/${importId}/confirm`, {
      method: "POST",
      body: { products: inputs },
    });
    setSaving(false);
    if (res.ok) return onDone(res.data.products);
    if (res.error.fields) {
      setErrors(res.error.fields);
      focusFirstError(res.error.fields);
    }
    setFormError(res.error.message);
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-bold">
          We found {drafts.length} product{drafts.length === 1 ? "" : "s"}
        </h2>
        <p className="text-sm text-ink-600">Check names and prices, fix anything we got wrong, and remove what you don’t sell.</p>
      </div>
      {missingPrices > 0 && (
        <Banner tone="info">
          {missingPrices === 1 ? "1 product has" : `${missingPrices} products have`} no price on the photo. Please add{" "}
          {missingPrices === 1 ? "it" : "them"}. We never guess prices.
        </Banner>
      )}
      {formError && <Banner>{formError}</Banner>}

      <ol className="flex flex-col gap-3">
        {drafts.map((d, i) => (
          <li
            key={i}
            className={`flex flex-col gap-4 rounded-2xl border bg-white p-4 ${
              !d.price.trim() ? "border-marigold-300 ring-1 ring-marigold-200" : "border-ink-200"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-ink-600">Product {i + 1}</span>
              {!d.price.trim() && (
                <span className="rounded-full bg-marigold-100 px-2 py-0.5 text-xs font-semibold text-marigold-900">Price needed</span>
              )}
            </div>
            <ProductFields
              prefix={`products.${i}.`}
              value={d}
              onChange={(next) => setDrafts((all) => all.map((x, j) => (j === i ? next : x)))}
              errors={errors}
            />
            <Button
              type="button"
              variant="ghost"
              className="self-start text-red-700 hover:bg-red-50"
              onClick={() => {
                setDrafts((all) => all.filter((_, j) => j !== i));
                setErrors({});
              }}
            >
              Remove this product
            </Button>
          </li>
        ))}
      </ol>

      <div className="sticky bottom-0 -mx-5 flex flex-col-reverse gap-2 border-t border-ink-200 bg-ink-50/95 px-5 py-4 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={save} loading={saving} disabled={drafts.length === 0}>
          Save {drafts.length} product{drafts.length === 1 ? "" : "s"}
        </Button>
      </div>
    </div>
  );
}
