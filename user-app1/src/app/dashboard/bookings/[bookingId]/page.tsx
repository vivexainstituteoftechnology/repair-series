import { Suspense } from "react";
import { BookingDetail } from "@/app/dashboard/bookings/[bookingId]/booking-detail";

export const metadata = {
  title: "Booking details",
  description: "Track your Repair Series booking in real time.",
};

export function generateStaticParams() {
  return [{ bookingId: "active" }];
}

export default async function BookingDetailPage({
  params,
}: {
  params: Promise<{ bookingId: string }>;
}) {
  const { bookingId } = await params;
  return (
    <Suspense fallback={<div className="py-12" />}>
      <BookingDetail bookingId={bookingId} />
    </Suspense>
  );
}
