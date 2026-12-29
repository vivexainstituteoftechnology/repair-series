import { Container } from "@/components/container";
import { Skeleton } from "@/components/ui/skeleton";

export default function SearchLoading() {
  return (
    <div className="min-h-[80vh] bg-[#F8F6F4] pb-12 pt-4 md:py-8">
      <Container className="max-w-5xl">
        {/* Search input bar */}
        <Skeleton className="h-12 w-full rounded-xl" />
        <Skeleton className="mt-3 h-4 w-40 rounded" />

        {/* Result rows */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="flex gap-3.5 rounded-xl border border-slate-200/80 bg-white p-3.5"
            >
              <Skeleton className="size-20 shrink-0 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-3/4 rounded" />
                <Skeleton className="h-3 w-1/2 rounded" />
                <div className="flex items-center justify-between pt-2">
                  <Skeleton className="h-5 w-16 rounded" />
                  <Skeleton className="h-8 w-20 rounded-lg" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </Container>
    </div>
  );
}
