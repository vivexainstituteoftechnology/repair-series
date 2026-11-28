import WallPanelProductDetailPage from "./product-client";

export function generateStaticParams() {
  return [
    { productId: "wp-acoustic-felt-oak" },
    { productId: "wp-calacatta-marble-uv" },
    { productId: "wp-charcoal-louver-charcoal-black" },
  ];
}

export default function Page() {
  return <WallPanelProductDetailPage />;
}
