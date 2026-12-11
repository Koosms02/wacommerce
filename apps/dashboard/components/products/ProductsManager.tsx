"use client";

import { useEffect, useState } from "react";
import type { ProductView } from "@wacommerce/shared";
import { useApi } from "@/lib/api";
import { Banner, LoadError, LoadingBlock } from "@/components/ui";
import { ImportFlow } from "./ImportFlow";
import { ProductEditor } from "./ProductEditor";
import { ProductList } from "./ProductList";

type Mode = { k: "list" } | { k: "add" } | { k: "import" } | { k: "edit"; product: ProductView };

/**
 * Products list with manual add/edit/delete and AI import.
 * Used by the onboarding products step and the Products page.
 */
export function ProductsManager({ onChange }: { onChange?: (products: ProductView[]) => void }) {
  const { data, loading, error, reload } = useApi<{ products: ProductView[] }>("/products");
  const [mode, setMode] = useState<Mode>({ k: "list" });
  const [local, setLocal] = useState<ProductView[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Tell the parent how many products exist once loaded (the onboarding step needs it).
  useEffect(() => {
    if (data) onChange?.(data.products);
  }, [data, onChange]);

  if (loading) return <LoadingBlock label="Loading your products…" />;
  if (error) return <LoadError message={error.message} onRetry={reload} />;

  const products = local ?? data?.products ?? [];
  const update = (next: ProductView[]) => {
    setLocal(next);
    onChange?.(next);
  };
  const back = () => {
    setMode({ k: "list" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (mode.k === "import") {
    return (
      <ImportFlow
        onCancel={back}
        onDone={(saved) => {
          update([...products, ...saved]);
          setNotice(`Saved ${saved.length} product${saved.length === 1 ? "" : "s"}.`);
          back();
        }}
      />
    );
  }
  if (mode.k === "add" || mode.k === "edit") {
    const editing = mode.k === "edit" ? mode.product : undefined;
    return (
      <ProductEditor
        product={editing}
        onCancel={back}
        onSaved={(p) => {
          update(editing ? products.map((x) => (x.productId === p.productId ? p : x)) : [...products, p]);
          setNotice(editing ? "Changes saved." : `Added ${p.name}.`);
          back();
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {notice && <Banner tone="success">{notice}</Banner>}

      <div className="grid gap-3 sm:grid-cols-2">
        <ChoiceCard
          title="Upload photos or a price list"
          text="We read them and fill in your products for you to check."
          badge="Fastest"
          onClick={() => {
            setNotice(null);
            setMode({ k: "import" });
          }}
        />
        <ChoiceCard
          title="Add products manually"
          text="Type in a name, price and photo."
          onClick={() => {
            setNotice(null);
            setMode({ k: "add" });
          }}
        />
      </div>

      {products.length > 0 ? (
        <section className="flex flex-col gap-2" aria-labelledby="your-products">
          <h2 id="your-products" className="text-sm font-semibold text-stone-800">
            Your products ({products.length})
          </h2>
          <ProductList
            products={products}
            onEdit={(product) => {
              setNotice(null);
              setMode({ k: "edit", product });
            }}
            onDeleted={(id) => update(products.filter((p) => p.productId !== id))}
          />
        </section>
      ) : (
        <p className="rounded-xl border border-dashed border-stone-300 bg-white p-4 text-center text-sm text-stone-600">
          No products yet.
        </p>
      )}
    </div>
  );
}

function ChoiceCard({ title, text, badge, onClick }: { title: string; text: string; badge?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-24 flex-col items-start gap-1 rounded-2xl border border-stone-300 bg-white p-4 text-left transition-colors hover:border-brand-600 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
    >
      <span className="flex items-center gap-2">
        <span className="text-base font-semibold">{title}</span>
        {badge && <span className="rounded-full bg-brand-100 px-2 py-0.5 text-xs font-semibold text-brand-900">{badge}</span>}
      </span>
      <span className="text-sm text-stone-600">{text}</span>
    </button>
  );
}
