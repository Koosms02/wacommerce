"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import type { ProductView } from "@wacommerce/shared";
import { StepHeader } from "@/components/StepHeader";
import { StepNav } from "@/components/StepNav";
import { ProductsManager } from "@/components/products/ProductsManager";

export default function ProductsStep() {
  const [count, setCount] = useState<number | null>(null);
  const onChange = useCallback((products: ProductView[]) => setCount(products.length), []);

  return (
    <>
      <StepHeader title="Add your products">
        <p>Your assistant can only sell what it knows about. Add at least one product. You can add more later.</p>
      </StepHeader>

      <ProductsManager onChange={onChange} />

      <StepNav back="/onboarding/profile">
        {count ? (
          <Link
            href="/onboarding/settings"
            className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-700 px-5 text-base font-semibold text-white hover:bg-brand-800 sm:w-auto"
          >
            Continue
          </Link>
        ) : (
          <p className="text-sm text-stone-600">Add at least one product to continue.</p>
        )}
      </StepNav>
    </>
  );
}
