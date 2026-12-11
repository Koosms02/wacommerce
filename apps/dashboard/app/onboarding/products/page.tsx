"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import type { ProductView } from "@wacommerce/shared";
import { StepHeader } from "@/components/StepHeader";
import { StepNav } from "@/components/StepNav";
import { buttonClass } from "@/components/ui";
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
            className={buttonClass("primary", "w-full sm:w-auto")}
          >
            Continue
          </Link>
        ) : (
          <p className="text-sm font-medium text-ink-700">Add at least one product to continue.</p>
        )}
      </StepNav>
    </>
  );
}
