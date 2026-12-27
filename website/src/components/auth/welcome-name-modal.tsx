"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { completeCustomerProfileName } from "@/lib/firebase/auth-phone";

export function WelcomeNameModal({
  open,
  onCompleted,
}: {
  open: boolean;
  onCompleted: (name: string) => void;
}) {
  const [fullName, setFullName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open || typeof document === "undefined") return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleaned = fullName.trim();
    if (cleaned.length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }

    setSaving(true);
    try {
      const saved = await completeCustomerProfileName(cleaned);
      onCompleted(saved);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save your profile. Please try again.",
      );
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#0a0f1c]/60 px-4 backdrop-blur-sm animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-name-title"
    >
      <div className="relative z-[10000] w-full max-w-md overflow-hidden rounded-[28px] border border-orange-100 bg-white p-7 shadow-2xl">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-[#FDE7DD] px-3 py-1 text-xs font-bold text-[#9A4206]">
          <Sparkles className="size-3.5 text-[#C45508]" />
          <span>Account Setup</span>
        </div>

        <h2
          id="welcome-name-title"
          className="text-2xl font-extrabold tracking-tight text-[#0a0f1c]"
        >
          Welcome to Repair Series!
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#64748b]">
          Let&apos;s get to know you. Please enter your name to create your
          account.
        </p>

        {error ? (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="rs-welcome-full-name"
              className="mb-1.5 block text-sm font-semibold text-[#0a0f1c]"
            >
              Full Name
            </label>
            <input
              id="rs-welcome-full-name"
              type="text"
              autoFocus
              autoComplete="name"
              value={fullName}
              disabled={saving}
              onChange={(e) => {
                setFullName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Rahul Sharma"
              className="h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm font-medium text-slate-900 placeholder:text-gray-400 outline-none transition-all focus:border-[#C45508] focus:ring-2 focus:ring-[#C45508]/20"
            />
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={saving || fullName.trim().length < 2}
            className="w-full rounded-full bg-[#C45508] text-white font-bold hover:bg-[#9A4206] cursor-pointer"
          >
            {saving ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="size-4 animate-spin" />
                <span>Creating Account...</span>
              </span>
            ) : (
              "Continue"
            )}
          </Button>
        </form>
      </div>
    </div>,
    document.body,
  );
}
