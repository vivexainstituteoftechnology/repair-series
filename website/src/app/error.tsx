"use client";

import { useEffect } from "react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app-error]", error?.message, error?.digest);
  }, [error]);

  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center px-6 py-16 text-center">
      <h1 className="text-xl font-bold text-[#0A0F1C]">Something went wrong</h1>
      <p className="mt-2 max-w-md text-sm text-[#64748B]">
        We hit an unexpected issue loading this page. Please try again.
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="mt-6 rounded-lg bg-[#C86A37] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#9A4206]"
      >
        Try again
      </button>
    </div>
  );
}
