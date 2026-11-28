import WallPanelCategoryPage from "./category-client";

export function generateStaticParams() {
  return [
    { id: "charcoal-louvers" },
    { id: "acoustic-slats" },
    { id: "uv-marble-sheets" },
  ];
}

export default function Page() {
  return <WallPanelCategoryPage />;
}
