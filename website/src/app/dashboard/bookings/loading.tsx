import { Container } from "@/components/container";
import { Skeleton, SkeletonBookingCard } from "@/components/ui/skeleton";

export default function MyBookingsLoading() {
  return (
    <div className="min-h-[80vh] bg-[#F8F6F4] pb-16 pt-3 md:py-8">
      <Container className="max-w-3xl space-y-4">
        {/* Search bar */}
        <Skeleton className="h-11 w-full rounded-xl" />

        {/* Filter pills */}
        <div className="flex gap-2 overflow-hidden pb-1">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-20 shrink-0 rounded-full" />
          ))}
        </div>

        {/* Booking cards */}
        <div className="space-y-3 pt-1">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonBookingCard key={i} />
          ))}
        </div>
      </Container>
    </div>
  );
}
