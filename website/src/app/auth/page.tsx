import { Suspense } from "react";
import { SignInForm } from "@/app/auth/sign-in-form";

export const metadata = {
  title: "Sign in",
  description: "Sign in to Repair Series to manage bookings and profile.",
};

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] bg-white px-5 pt-16">
          <div className="mx-auto max-w-md space-y-4">
            <div className="size-12 animate-pulse rounded-2xl bg-slate-100" />
            <div className="h-7 w-56 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-4 w-72 animate-pulse rounded-md bg-slate-100" />
            <div className="mt-6 h-13 w-full animate-pulse rounded-xl bg-slate-100" />
          </div>
        </div>
      }
    >
      <SignInForm />
    </Suspense>
  );
}
