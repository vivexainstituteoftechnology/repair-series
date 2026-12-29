import { Container } from "@/components/container";
import { Skeleton, SkeletonServiceCard } from "@/components/ui/skeleton";

export default function CleaningLoading() {
  return (
    <div className="min-h-[80vh] bg-[#F8F6F4] pb-12 pt-3 md:py-8">
      <Container>
        {/* Promo / Hero Banner */}
        <Skeleton className="h-44 sm:h-56 w-full rounded-xl" />

        {/* Cleaning category icon strip */}
        <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="flex flex-col items-center gap-2 rounded-xl border border-slate-200/80 bg-white p-3"
            >
              <Skeleton className="size-12 rounded-lg" />
              <Skeleton className="h-3 w-16 rounded" />
            </div>
          ))}
        </div>

        {/* Service sections */}
        <div className="mt-8 space-y-8">
          <div>
            <Skeleton className="mb-4 h-6 w-48 rounded-md" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <SkeletonServiceCard key={i} />
              ))}
            </div>
          </div>
        </div>
      </Container>
    </div>
  );
}
