import { Container } from "@/components/container";
import { Skeleton, SkeletonCheckoutSummary } from "@/components/ui/skeleton";

export default function CartLoading() {
  return (
    <div className="min-h-[75vh] bg-[#FBFBFB] pt-4 pb-28 md:bg-[#F8FAFC] md:py-10">
      <Container className="max-w-4xl">
        <Skeleton className="h-7 w-36 rounded-md" />
        <Skeleton className="mt-2 h-4 w-56 rounded" />

        <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_360px]">
          <div className="space-y-3.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="flex gap-3.5 rounded-xl border border-slate-200/80 bg-white p-4"
              >
                <Skeleton className="size-16 sm:size-20 shrink-0 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <div className="flex justify-between gap-2">
                    <Skeleton className="h-4 w-3/5 rounded" />
                    <Skeleton className="h-4 w-16 rounded" />
                  </div>
                  <Skeleton className="h-3 w-20 rounded" />
                  <div className="flex items-center justify-between pt-2">
                    <Skeleton className="h-9 w-24 rounded-lg" />
                    <Skeleton className="h-6 w-16 rounded" />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <SkeletonCheckoutSummary />
        </div>
      </Container>
    </div>
  );
}
