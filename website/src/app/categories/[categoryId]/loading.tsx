import { Container } from "@/components/container";
import { Skeleton, SkeletonServiceCard } from "@/components/ui/skeleton";

export default function CategoryLoading() {
  return (
    <div className="min-h-[80vh] bg-[#F8F6F4] pb-12 pt-4 md:py-8">
      <Container>
        {/* Category header */}
        <div className="flex items-center gap-4 rounded-xl border border-slate-200/80 bg-white p-4 sm:p-6">
          <Skeleton className="size-16 sm:size-20 shrink-0 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-6 w-48 sm:w-64 rounded-md" />
            <Skeleton className="h-4 w-full max-w-md rounded" />
          </div>
        </div>

        {/* Subcategory filter pills */}
        <div className="mt-4 flex gap-2 overflow-hidden pb-1">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-28 shrink-0 rounded-full" />
          ))}
        </div>

        {/* Service cards grid */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonServiceCard key={i} />
          ))}
        </div>
      </Container>
    </div>
  );
}
