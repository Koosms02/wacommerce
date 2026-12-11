import { ProductsManager } from "@/components/products/ProductsManager";
import { StepHeader } from "@/components/StepHeader";

export default function ProductsPage() {
  return (
    <>
      <StepHeader title="Products">
        <p>Your assistant only offers what is listed here, at these prices.</p>
      </StepHeader>
      <ProductsManager />
    </>
  );
}
