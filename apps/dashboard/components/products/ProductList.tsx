"use client";

import { useState } from "react";
import { formatRand, type ProductView } from "@wacommerce/shared";
import { api } from "@/lib/api";
import { Banner, Button } from "@/components/ui";

export function ProductList({
  products,
  onEdit,
  onDeleted,
}: {
  products: ProductView[];
  onEdit: (p: ProductView) => void;
  onDeleted: (productId: string) => void;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(id: string) {
    setDeleting(id);
    setError(null);
    const res = await api(`/products/${id}`, { method: "DELETE" });
    setDeleting(null);
    setConfirming(null);
    if (res.ok) onDeleted(id);
    else setError(res.error.message);
  }

  return (
    <div className="flex flex-col gap-2">
      {error && <Banner>{error}</Banner>}
      <ul className="flex flex-col gap-2">
        {products.map((p) => (
          <li key={p.productId} className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-white p-3">
            <div className="flex items-center gap-3">
              <div className="size-14 shrink-0 overflow-hidden rounded-lg bg-stone-100">
                {p.imageUrls[0] && (
                  // eslint-disable-next-line @next/next/no-img-element -- short-lived presigned URL
                  <img src={p.imageUrls[0]} alt="" className="size-full object-cover" loading="lazy" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{p.name}</p>
                <p className="text-sm text-stone-600">
                  {formatRand(p.priceCents)}
                  {p.variants.length > 0 && ` · ${p.variants.length} option${p.variants.length > 1 ? "s" : ""}`}
                  {p.stock !== null && ` · ${p.stock} in stock`}
                </p>
              </div>
              {confirming !== p.productId && (
                <div className="flex shrink-0 gap-1">
                  <Button variant="ghost" className="px-3" onClick={() => onEdit(p)}>
                    Edit
                  </Button>
                  <Button variant="ghost" className="px-3 text-red-700 hover:bg-red-50" onClick={() => setConfirming(p.productId)}>
                    Delete
                  </Button>
                </div>
              )}
            </div>
            {confirming === p.productId && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-red-50 p-3">
                <p className="flex-1 text-sm text-red-900">Delete {p.name}? Customers will no longer see it.</p>
                <Button variant="secondary" onClick={() => setConfirming(null)}>
                  Keep
                </Button>
                <Button className="bg-red-700 hover:bg-red-800" loading={deleting === p.productId} onClick={() => remove(p.productId)}>
                  Delete
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
