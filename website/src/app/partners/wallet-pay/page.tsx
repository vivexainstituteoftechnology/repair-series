import type { Metadata } from "next";
import PartnerWalletPayClient from "./wallet-pay-client";

export const metadata: Metadata = {
  title: "Partner Settlement Checkout | Repair Series",
  description: "Partner wallet settlement portal for Repair Series technicians.",
  robots: { index: false, follow: false },
};

export default function PartnerWalletPayPage() {
  return <PartnerWalletPayClient />;
}
