"use client";

import { useMemo } from "react";
import { Sparkles } from "lucide-react";
import { RemoteImage as Image } from "@/components/remote-image";
import { useCatalog } from "@/context/catalog-context";
import { useCart } from "@/context/cart-context";
import { useServiceModal } from "@/context/service-modal-context";
import { AddToCartButton } from "@/components/services/add-to-cart-button";
import { isComingSoonService } from "@/lib/catalog/slug";
import { getServicePrice } from "@/lib/services/pricing";
import type { ServiceDoc } from "@/lib/booking/types";

function serviceImageOf(s: ServiceDoc): string {
  return String(s.imageUrl || s.image || s.homeImage || "").trim();
}

export function RelatedCartServices() {
  const { services } = useCatalog();
  const { items } = useCart();
  const { openServiceModal } = useServiceModal();

  const suggestions = useMemo(() => {
    if (!services.length || !items.length) return [];
    const inCartIds = new Set(items.map((i) => i.serviceId));
    const cartCatIds = new Set(
      items.map((i) => String(i.categoryId || "").trim()).filter(Boolean),
    );
    const cartCatNames = new Set(
      services
        .filter((s) => inCartIds.has(s.id))
        .map((s) => String(s.categoryName || s.serviceCategoryName || "").trim().toLowerCase())
        .filter(Boolean),
    );

    const eligible = services.filter((s) => {
      if (String(s.status || "").trim().toLowerCase() === "inactive") return false;
      if (isComingSoonService(s)) return false;
      if (inCartIds.has(s.id)) return false;
      const price = getServicePrice(s);
      return price != null && price > 0;
    });

    const sameCategory: ServiceDoc[] = [];
    const otherPopular: ServiceDoc[] = [];

    for (const s of eligible) {
      const sCatId = String(s.categoryId || s.serviceCategoryId || "").trim();
      const sCatName = String(s.categoryName || s.serviceCategoryName || "")
        .trim()
        .toLowerCase();
      if (
        (sCatId && cartCatIds.has(sCatId)) ||
        (sCatName && cartCatNames.has(sCatName))
      ) {
        sameCategory.push(s);
      } else {
        otherPopular.push(s);
      }
    }

    return [...sameCategory, ...otherPopular].slice(0, 8);
  }, [services, items]);

  if (suggestions.length === 0) return null;

  return (
    <section
      aria-label="Recommended related services"
      className="min-w-0 overflow-hidden rounded-2xl border border-orange-100 bg-white p-3.5 sm:p-4 shadow-xs"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-[#C86A37]" />
          <h2 className="text-sm font-extrabold text-[#0a0f1c] sm:text-base">
            You may also need
          </h2>
        </div>
        <span className="text-[11px] font-semibold text-[#64748b]">
          Add in 1 tap
        </span>
      </div>

      <div className="-mx-1 flex snap-x snap-mandatory gap-2.5 sm:gap-3 overflow-x-auto px-1 pb-2 no-scrollbar">
        {suggestions.map((service) => {
          const title = String(service.name ?? service.title ?? "Service").trim();
          const img = serviceImageOf(service);
          const price = getServicePrice(service) ?? 0;
          return (
            <div
              key={service.id}
              className="flex w-[148px] shrink-0 snap-start flex-col justify-between rounded-2xl border border-slate-200/80 bg-[#FDFCFB] p-2.5 shadow-2xs transition hover:border-[#C86A37]/40 sm:w-[172px]"
            >
              <button
                type="button"
                onClick={() => openServiceModal(service)}
                className="text-left"
              >
                <div className="relative h-24 w-full overflow-hidden rounded-xl bg-slate-100">
                  {img ? (
                    <Image
                      src={img}
                      alt={title}
                      fill
                      className="object-cover"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-[#C86A37]">
                      <Sparkles className="size-5" />
                    </div>
                  )}
                </div>
                <div className="mt-2 line-clamp-2 min-h-[2.25rem] text-xs font-bold leading-snug text-[#0a0f1c]">
                  {title}
                </div>
                <div className="mt-1 text-xs font-extrabold text-[#C86A37]">
                  ₹{price.toLocaleString("en-IN")}
                </div>
              </button>

              <div className="mt-2.5">
                <AddToCartButton
                  service={service}
                  size="sm"
                  className="w-full justify-center text-xs"
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
