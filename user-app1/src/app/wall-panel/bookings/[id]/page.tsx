import WallPanelBookingDetailPage from "./booking-client";

export function generateStaticParams() {
  return [{ id: "active" }];
}

export default function Page() {
  return <WallPanelBookingDetailPage />;
}
