import type { Metadata } from "next";
import { Suspense } from "react";
import { CartCheckoutClient } from "./cart-checkout";
import { Container } from "@/components/container";

export const metadata: Metadata = {
  title: "Checkout | Repair Series",
  description: "Complete your Repair Series booking address, slot, and payment.",
  alternates: { canonical: "https://www.repairseries.in/cart/checkout" },
  robots: { index: false, follow: false },
};

export default function CartCheckoutPage() {
  return (
    <Suspense
      fallback={
        <Container className="py-16 text-center">
          <p className="text-sm text-neutral-500">Loading checkout...</p>
        </Container>
      }
    >
      <CartCheckoutClient />
    </Suspense>
  );
}
