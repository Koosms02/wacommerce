"use client";

import { useState } from "react";
import type { ProductView } from "@wacommerce/shared";
import { api, focusFirstError } from "@/lib/api";
import { Banner, Button } from "@/components/ui";
import { ProductFields } from "./ProductFields";
import { emptyProduct, toFormState, toProductInput } from "./productForm";

/** Add a product manually, or edit an existing one. */
export function ProductEditor({
  product,
  onSaved,
  onCancel,
}: {
  product?: ProductView;
  onSaved: (p: ProductView) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState(() => (product ? toFormState(product) : emptyProduct()));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const { input, errors: found } = toProductInput(form);
    if (!input) {
      setErrors(found);
      focusFirstError(found);
      return;
    }
    setSaving(true);
    const res = product
      ? await api<{ product: ProductView }>(`/products/${product.productId}`, { method: "PUT", body: input })
      : await api<{ product: ProductView }>("/products", { method: "POST", body: input });
    setSaving(false);
    if (res.ok) return onSaved(res.data.product);
    if (res.error.fields) {
      setErrors(res.error.fields);
      focusFirstError(res.error.fields);
    }
    setFormError(res.error.message);
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-5 rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
      <h2 className="text-lg font-bold">{product ? "Edit product" : "Add a product"}</h2>
      {formError && <Banner>{formError}</Banner>}
      <ProductFields value={form} onChange={setForm} errors={errors} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {product ? "Save changes" : "Add product"}
        </Button>
      </div>
    </form>
  );
}
