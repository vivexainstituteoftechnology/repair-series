import type { Metadata } from "next";
import DashboardClientLayout from "./dashboard-client-layout";

export const metadata: Metadata = {
  title: "My Account | Repair Series",
  description: "Manage your bookings, saved addresses, and Repair Series account.",
  robots: { index: false, follow: false },
};

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <DashboardClientLayout>{children}</DashboardClientLayout>;
}
