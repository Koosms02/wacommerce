import { ProductsManager } from "@/components/products/ProductsManager";
import { SimplePage } from "@/components/SimplePage";

export default function ProductsPage() {
  return (
    <SimplePage title="Products">
      <ProductsManager />
    </SimplePage>
  );
}
