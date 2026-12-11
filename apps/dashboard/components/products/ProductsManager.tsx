"use client";

import { useEffect, useState } from "react";
import type { ProductView } from "@wacommerce/shared";
import { useApi } from "@/lib/api";
import { Banner, Icon, LoadError, LoadingBlock, type IconName } from "@/components/ui";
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

      <div className="flex flex-col gap-3">
        <ChoiceCard
          primary
          icon="camera"
          title="Upload photos or a price list"
          text="We read them and fill in your products for you to check."
          badge="Fastest"
          onClick={() => {
            setNotice(null);
            setMode({ k: "import" });
          }}
        />
        <ChoiceCard
          icon="pencil"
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
          <h2 id="your-products" className="text-lg font-semibold text-ink-950">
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
        <div className="flex items-start gap-3 rounded-xl border border-dashed border-ink-300 px-4 py-5">
          <Icon name="box" className="mt-0.5 size-5 shrink-0 text-ink-500" />
          <p className="text-[0.9375rem] leading-snug text-ink-700">
            <span className="font-semibold text-ink-900">Your products will show here.</span> Your assistant uses
            their names, prices and options to answer customers.
          </p>
        </div>
      )}
    </div>
  );
}

function ChoiceCard({
  title,
  text,
  badge,
  icon,
  primary,
  onClick,
}: {
  title: string;
  text: string;
  badge?: string;
  icon: IconName;
  primary?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex min-h-20 w-full items-center gap-4 rounded-2xl border p-4 text-left transition-[border-color,background-color,transform] duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35 ${
        primary
          ? "border-brand-200 bg-brand-50 hover:border-brand-600"
          : "border-ink-300 bg-white hover:border-ink-400 hover:bg-ink-50"
      }`}
    >
      <span
        className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${
          primary ? "bg-brand-700 text-white" : "bg-ink-100 text-ink-700"
        }`}
      >
        <Icon name={icon} className="size-[1.375rem]" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-base font-semibold text-ink-950">{title}</span>
          {badge && (
            <span className="rounded-full bg-marigold-300 px-2 py-0.5 text-xs font-semibold text-marigold-950">{badge}</span>
          )}
        </span>
        <span className="text-sm leading-snug text-ink-600">{text}</span>
      </span>
      <Icon
        name="arrow-right"
        className="size-5 shrink-0 text-ink-500 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
      />
    </button>
  );
}
