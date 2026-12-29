import { Container } from "@/components/container";
import { Skeleton } from "@/components/ui/skeleton";

export default function BookingDetailLoading() {
  return (
    <div className="min-h-[80vh] bg-[#F8F6F4] pb-16 pt-3 md:py-8">
      <Container className="max-w-3xl space-y-4">
        {/* Service detail card */}
        <div className="flex gap-3.5 rounded-xl border border-slate-200/80 bg-white p-4">
          <Skeleton className="size-20 shrink-0 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-3/4 rounded" />
            <Skeleton className="h-3.5 w-1/3 rounded" />
            <Skeleton className="h-4 w-24 rounded" />
          </div>
        </div>

        {/* Booking details block */}
        <div className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4">
          <Skeleton className="h-4 w-32 rounded" />
          <Skeleton className="h-4 w-2/3 rounded" />
          <Skeleton className="h-4 w-full rounded" />
          <Skeleton className="h-4 w-40 rounded" />
        </div>

        {/* 4-step status timeline */}
        <div className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4">
          <Skeleton className="h-4 w-28 rounded" />
          <div className="grid grid-cols-4 gap-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex flex-col items-center gap-2">
                <Skeleton className="size-7 rounded-full" />
                <Skeleton className="h-3 w-14 rounded" />
              </div>
            ))}
          </div>
        </div>

        {/* Payment summary */}
        <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-white p-4">
          <Skeleton className="h-4 w-36 rounded" />
          <Skeleton className="h-4 w-full rounded" />
          <Skeleton className="h-4 w-full rounded" />
          <Skeleton className="h-5 w-full rounded pt-2" />
        </div>
      </Container>
    </div>
  );
}
