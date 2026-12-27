import { MyBookings } from "@/app/dashboard/bookings/my-bookings";

export const metadata = {
  title: "My Bookings",
  description: "Track your Repair Series bookings in real time.",
};

export default function BookingsDashboardPage() {
  return <MyBookings />;
}
