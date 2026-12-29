"use client";

import Link from "next/link";
import { doc, getDoc } from "firebase/firestore";
import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Container } from "@/components/container";
import { getDb } from "@/lib/firebase/firestore";
import type { ServiceDoc } from "@/lib/booking/types";
import { PromoBannerSection } from "@/components/home/promo-banner";
import { bannerSectionsForComingSoon } from "@/lib/banners/sections";
import { ComingSoonNotice } from "@/components/coming-soon-notice";

export function ComingSoonDetail({ serviceIdOrSlug }: { serviceIdOrSlug: string }) {
  const [service, setService] = useState<ServiceDoc | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const db = getDb();
      if (!db) {
        setLoading(false);
        return;
      }
      try {
        const direct = await getDoc(doc(db, "services", serviceIdOrSlug));
        if (direct.exists()) {
          if (mounted) {
            setService({ id: direct.id, ...(direct.data() as object) } as ServiceDoc);
          }
          return;
        }
        const { collection, getDocs, query, where } = await import("firebase/firestore");
        const bySlug = await getDocs(
          query(collection(db, "services"), where("slug", "==", serviceIdOrSlug)),
        );
        if (!bySlug.empty && mounted) {
          const d = bySlug.docs[0];
          setService({ id: d.id, ...(d.data() as object) } as ServiceDoc);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [serviceIdOrSlug]);

  if (loading) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div className="h-80 animate-pulse rounded-2xl bg-slate-200/70" />
      </div>
    );
  }

  const name = service?.name ?? service?.title ?? undefined;

  return (
    <div className="min-h-[75vh] bg-[#F8F6F4] pb-20 pt-6">
      <Container className="max-w-2xl">
        <PromoBannerSection section={bannerSectionsForComingSoon(service)} />
        <Link
          href="/"
          className="mb-4 inline-flex items-center text-sm font-semibold text-[#64748B] transition-colors hover:text-[#C86A37]"
        >
          <ArrowLeft className="mr-2 size-4" /> Back to Home
        </Link>

        <ComingSoonNotice
          name={name}
          browseHref="/services"
          browseLabel="Browse Available Services"
        />
      </Container>
    </div>
  );
}
