"use client";

import Link from "next/link";
import { RemoteImage as Image } from "@/components/remote-image";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowLeft, Clock, Loader2, Minus, Plus, ShieldCheck, ShoppingBag, Trash2, UserCheck } from "lucide-react";
import { Container } from "@/components/container";
import { useCart } from "@/context/cart-context";
import { type CartItem } from "@/lib/cart/storage";
import {
  buildLocalCheckoutQuote,
  calculateBookingCharges,
} from "@/lib/pricing";
import { SectionPromoBanner } from "@/components/home/promo-banner";
import { RelatedCartServices } from "@/components/cart/related-cart-services";
import { useAuth } from "@/hooks/use-auth";
import { getDb } from "@/lib/firebase/firestore";
import {
  calculateDiscount,
  validateCoupon,
  type CouponResult,
} from "@/lib/coupons/validate";

export default function CartPageClient() {
  const router = useRouter();
  const { items, updateQuantity, removeItem, clearCart } = useCart();
  const { user } = useAuth();
  const db = useMemo(() => getDb(), []);

  const [promoCode, setPromoCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<CouponResult | null>(null);
  const [promoError, setPromoError] = useState("");
  const [promoLoading, setPromoLoading] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);

  const pricingItems = useMemo(
    () =>
      items.map((i: CartItem) => ({
        lineId: i.lineId,
        serviceId: i.serviceId,
        variationId: i.variationId,
        categoryId: i.categoryId,
        unitPrice: i.price,
        quantity: i.quantity,
      })),
    [items],
  );
  const charges = useMemo(
    () => calculateBookingCharges(pricingItems),
    [pricingItems],
  );
  const discountAmount = useMemo(
    () => calculateDiscount(charges.serviceSubtotal + charges.convenienceFee, appliedCoupon),
    [charges.serviceSubtotal, charges.convenienceFee, appliedCoupon],
  );
  const quote = useMemo(
    () =>
      items.length
        ? buildLocalCheckoutQuote({
            items: pricingItems,
            discountAmount,
          })
        : null,
    [items.length, pricingItems, discountAmount],
  );

  const applyPromo = async () => {
    if (!db) {
      setPromoError("Firebase is not configured.");
      return;
    }
    setPromoLoading(true);
    setPromoError("");
    try {
      const result = await validateCoupon(
        db,
        promoCode,
        charges.serviceSubtotal + charges.convenienceFee,
      );
      if (!result.valid) {
        setAppliedCoupon(null);
        setPromoError(result.message);
        return;
      }
      setAppliedCoupon(result);
      try {
        sessionStorage.setItem(
          "rs_cart_promo",
          JSON.stringify({ code: result.code, at: Date.now() }),
        );
      } catch {
        /* optional */
      }
    } catch (e) {
      setAppliedCoupon(null);
      setPromoError(e instanceof Error ? e.message : "Could not apply promo.");
    } finally {
      setPromoLoading(false);
    }
  };

  const checkout = () => {
    if (items.length === 0 || checkoutBusy) return;
    setCheckoutBusy(true);
    if (!user) {
      router.push("/auth?return=/cart/checkout");
      return;
    }
    router.push("/cart/checkout");
  };

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 overflow-x-hidden bg-[#FBFBFB] pt-3 pb-32 md:pb-12 md:bg-[#F8FAFC] md:py-10 min-h-[75vh]">
      <Container className="max-w-4xl">
        {/* Compact Mobile App-Like Header */}
        <div className="flex items-center justify-between gap-3 md:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => router.back()}
              aria-label="Go back"
              className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-800 shadow-2xs active:scale-95 transition"
            >
              <ArrowLeft className="size-4.5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-extrabold text-[#1A1A1A] leading-tight">
                Service <span className="text-[#C86A37]">Cart</span>
              </h1>
              <p className="text-xs font-medium text-[#64748b]">
                {items.length} {items.length === 1 ? "service" : "services"} selected
              </p>
            </div>
          </div>
          {items.length > 0 ? (
            <button
              type="button"
              onClick={clearCart}
              className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-red-50 hover:text-red-600 active:scale-95 transition"
            >
              Clear all
            </button>
          ) : null}
        </div>

        <h1 className="hidden text-3xl font-extrabold text-[#0a0f1c] md:block">Your Cart</h1>
        <p className="mt-2 hidden text-sm text-[#64748b] md:block">
          Review services before booking. Book Now remains the fastest way to schedule a visit.
        </p>

        <div className="-mx-4 mt-3 md:mx-0">
          <SectionPromoBanner section="cart" />
        </div>

        {items.length === 0 ? (
          <div className="mt-8 sm:mt-12 flex flex-col items-center rounded-3xl border border-dashed border-gray-200 bg-white px-5 py-14 sm:py-16 text-center shadow-xs">
            <ShoppingBag className="mb-4 size-14 text-gray-300" />
            <h2 className="text-xl font-bold text-[#0a0f1c]">Your cart is empty</h2>
            <p className="mt-1 max-w-sm text-sm text-[#64748b]">Explore our doorstep home repair, maintenance, and cleaning services.</p>
            <Link
              href="/services"
              className="mt-6 inline-flex h-12 items-center justify-center rounded-xl bg-gradient-to-r from-[#C86A37] to-[#A85028] px-8 text-sm font-bold text-white shadow-sm transition hover:opacity-95 active:scale-95"
            >
              Browse All Services
            </Link>
          </div>
        ) : (
          <div className="mt-5 sm:mt-8 grid gap-5 sm:gap-8 lg:grid-cols-[1fr_360px]">
            <div className="space-y-3.5 sm:space-y-4 min-w-0">
              {items.map((item) => (
                <div
                  key={item.lineId}
                  className="flex gap-3 sm:gap-4 rounded-2xl border border-black/5 bg-white p-3.5 sm:p-4 shadow-xs transition hover:shadow-sm"
                >
                  <div className="relative size-16 sm:size-20 shrink-0 overflow-hidden rounded-xl bg-gray-100">
                    {item.imageUrl ? (
                      <Image src={item.imageUrl} alt={item.name} fill className="object-cover" />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-[#0a0f1c] text-sm sm:text-base line-clamp-2 leading-snug">
                        {item.name}
                      </h3>
                      <span className="shrink-0 text-sm sm:text-base font-extrabold text-[#0a0f1c]">
                        ₹{(item.price * item.quantity).toLocaleString("en-IN")}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-medium text-[#64748b]">
                      ₹{item.price.toLocaleString("en-IN")} each
                    </p>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <div className="inline-flex items-center rounded-xl border border-gray-200 bg-gray-50/70">
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={() => updateQuantity(item.lineId, item.quantity - 1)}
                          className="flex size-9 items-center justify-center text-[#64748b] hover:text-[#0a0f1c] active:scale-90 transition-transform"
                        >
                          <Minus className="size-3.5" />
                        </button>
                        <span className="min-w-8 text-center text-sm font-bold text-[#0a0f1c]">{item.quantity}</span>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          onClick={() => updateQuantity(item.lineId, item.quantity + 1)}
                          className="flex size-9 items-center justify-center text-[#64748b] hover:text-[#0a0f1c] active:scale-90 transition-transform"
                        >
                          <Plus className="size-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item.lineId)}
                        className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-red-600 hover:bg-red-50 active:scale-95 transition"
                      >
                        <Trash2 className="size-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              {/* RepairSeries Promise Strip */}
              <div className="rounded-2xl border border-gray-100 bg-white p-3.5 sm:p-4 shadow-xs">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0a0f1c]">
                  <span className="flex size-4 items-center justify-center rounded-full bg-emerald-100 text-[10px] text-emerald-800 font-black">✓</span>
                  RepairSeries Promise
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2 text-center text-[11px] font-medium text-[#64748b]">
                  <div className="flex flex-col items-center gap-1 rounded-xl bg-slate-50 px-1.5 py-2">
                    <Clock className="size-3.5 text-[#C86A37]" />
                    <span className="leading-tight">On-time slots</span>
                  </div>
                  <div className="flex flex-col items-center gap-1 rounded-xl bg-slate-50 px-1.5 py-2">
                    <ShieldCheck className="size-3.5 text-emerald-600" />
                    <span className="leading-tight">Upfront pricing</span>
                  </div>
                  <div className="flex flex-col items-center gap-1 rounded-xl bg-slate-50 px-1.5 py-2">
                    <UserCheck className="size-3.5 text-slate-700" />
                    <span className="leading-tight">Verified pros</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center pt-0.5 px-0.5">
                <Link
                  href="/services"
                  className="inline-flex h-9 items-center text-xs font-bold text-[#C86A37] hover:underline"
                >
                  + Add more services
                </Link>
                <button
                  type="button"
                  onClick={clearCart}
                  className="hidden md:inline-flex h-9 items-center text-xs font-medium text-[#64748b] hover:text-red-600"
                >
                  Clear cart
                </button>
              </div>

              <RelatedCartServices />
            </div>

            <aside className="min-w-0 h-fit rounded-2xl border border-black/5 bg-white p-4 sm:p-6 shadow-xs lg:sticky lg:top-24">
              <h2 className="text-sm sm:text-base font-bold text-[#0a0f1c]">Coupons & Offers</h2>
              <div className="mt-2.5 flex gap-2">
                <input
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  placeholder="Enter coupon code"
                  className="h-11 sm:h-10 min-w-0 flex-1 rounded-xl border border-gray-200 px-3 text-sm sm:text-xs uppercase font-semibold focus:outline-[#C86A37]"
                />
                <button
                  type="button"
                  disabled={promoLoading}
                  onClick={() => void applyPromo()}
                  className="inline-flex h-11 sm:h-10 shrink-0 items-center rounded-xl bg-[#0a0f1c] px-4 text-xs font-bold text-white transition hover:bg-black active:scale-95"
                >
                  {promoLoading ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    "Apply"
                  )}
                </button>
              </div>
              {promoError ? (
                <p className="mt-2 text-xs text-red-600">{promoError}</p>
              ) : null}
              {appliedCoupon?.valid ? (
                <div className="mt-2 flex items-center justify-between rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
                  <span>✓ {appliedCoupon.code} applied!</span>
                  <span>{appliedCoupon.message}</span>
                </div>
              ) : null}

              <h2 className="mt-6 border-t border-gray-100 pt-4 text-base font-bold text-[#0a0f1c]">Price Details</h2>
              <dl className="mt-3 space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[#64748b]">Service Subtotal</dt>
                  <dd className="font-semibold text-[#0a0f1c]">
                    ₹{charges.serviceSubtotal.toLocaleString("en-IN")}
                  </dd>
                </div>
                {charges.convenienceFee > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-[#64748b]">Platform &amp; Convenience Fee</dt>
                    <dd className="font-semibold text-[#0a0f1c]">
                      ₹{charges.convenienceFee.toLocaleString("en-IN")}
                    </dd>
                  </div>
                ) : null}
                {charges.visitingCharge > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-[#64748b]">Visiting Charge</dt>
                    <dd className="font-semibold text-[#0a0f1c]">
                      ₹{charges.visitingCharge.toLocaleString("en-IN")}
                    </dd>
                  </div>
                ) : null}
                {charges.gstAmount > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-[#64748b]">GST (18%)</dt>
                    <dd className="font-semibold text-[#0a0f1c]">
                      ₹{charges.gstAmount.toLocaleString("en-IN")}
                    </dd>
                  </div>
                ) : null}
                {discountAmount > 0 ? (
                  <div className="flex justify-between text-emerald-700">
                    <dt className="font-medium">Coupon Discount</dt>
                    <dd className="font-bold">
                      -₹{discountAmount.toLocaleString("en-IN")}
                    </dd>
                  </div>
                ) : null}
                <div className="flex justify-between border-t border-gray-100 pt-3 text-base">
                  <dt className="font-bold text-[#0a0f1c]">Total Payable</dt>
                  <dd className="font-black text-[#C86A37]">
                    ₹{(quote?.cart.customerTotal ?? charges.customerTotal).toLocaleString("en-IN")}
                  </dd>
                </div>
              </dl>
              <button
                type="button"
                disabled={checkoutBusy || items.length === 0}
                onClick={checkout}
                className="mt-6 hidden md:inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#C86A37] to-[#A85028] text-sm font-bold text-white shadow-sm transition hover:opacity-95 active:scale-[0.98] disabled:opacity-60"
              >
                {checkoutBusy ? <Loader2 className="size-4 animate-spin" /> : null}
                <span>{checkoutBusy ? "Proceeding..." : "Proceed to Checkout"}</span>
              </button>
              <p className="mt-3 text-center text-[11px] text-[#64748b]">
                Multi-service cart books together when one partner covers all categories.
              </p>
            </aside>
          </div>
        )}
      </Container>

      {/* Mobile Sticky Checkout Action Bar (Single primary CTA on < md) */}
      {items.length > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-[0_-4px_20px_rgba(0,0,0,0.08)] backdrop-blur-md md:hidden">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-medium text-[#64748b]">Total to pay</div>
              <div className="text-xl font-black text-[#C86A37]">
                ₹{(quote?.cart.customerTotal ?? charges.customerTotal).toLocaleString("en-IN")}
              </div>
            </div>
            <button
              type="button"
              disabled={checkoutBusy}
              onClick={checkout}
              className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#C86A37] to-[#A85028] px-6 text-sm font-bold text-white shadow-sm transition-transform active:scale-95 disabled:opacity-60"
            >
              {checkoutBusy ? <Loader2 className="size-4 animate-spin" /> : null}
              <span>{checkoutBusy ? "Proceeding..." : "Proceed to Checkout"}</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
