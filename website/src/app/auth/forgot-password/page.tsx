import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/container";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = {
  title: "Account help | Repair Series",
  description: "Repair Series uses secure mobile OTP login.",
  alternates: { canonical: "https://www.repairseries.in/auth/forgot-password" },
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <Container className="py-12">
      <AuthShell
        title="Password login has moved"
        subtitle="Customers now sign in with a mobile number and OTP. No password reset is needed."
      >
        <Link
          href="/auth"
          className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-full bg-[#C86A37] hover:bg-[#A85028] text-sm font-bold text-white transition-colors"
        >
          Continue with mobile OTP
        </Link>
      </AuthShell>
    </Container>
  );
}
