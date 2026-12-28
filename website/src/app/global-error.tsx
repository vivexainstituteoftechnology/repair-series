"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col items-center justify-center bg-white px-6 py-16 text-center text-[#0A0F1C]">
        <h1 className="text-2xl font-bold">Repair Series ran into an error</h1>
        <p className="mt-2 max-w-md text-sm text-[#64748B]">
          Please refresh the page or tap below to retry.
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="mt-6 rounded-lg bg-[#C86A37] px-5 py-2.5 text-sm font-semibold text-white"
        >
          Retry
        </button>
      </body>
    </html>
  );
}
