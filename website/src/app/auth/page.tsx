import type { Metadata } from "next";
import { Suspense } from "react";
import { Container } from "@/components/container";
import { SignInForm } from "@/app/auth/sign-in-form";

export const metadata: Metadata = {
  title: "Sign in | Repair Series",
  description: "Sign in to Repair Series to manage bookings and profile.",
  alternates: { canonical: "https://www.repairseries.in/auth" },
  robots: { index: false, follow: false },
};

export default function AuthPage() {
  return (
    <Container className="py-12">
      <Suspense
        fallback={
          <div className="mx-auto h-64 max-w-md animate-pulse rounded-[24px] bg-muted/60" />
        }
      >
        <SignInForm />
      </Suspense>
    </Container>
  );
}

