import { Container } from "@/components/container";
import { Skeleton } from "@/components/ui/skeleton";

export default function WallPanelLoading() {
  return (
    <div className="min-h-[85vh] bg-[#FAF8F6] pb-16">
      <div className="border-b border-slate-200/80 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <Skeleton className="h-6 w-36 rounded" />
          <Skeleton className="h-9 w-28 rounded-lg" />
        </div>
      </div>

      <Container className="mt-5 space-y-6">
        <Skeleton className="h-52 sm:h-72 w-full rounded-xl" />

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-3">
              <Skeleton className="aspect-[4/3] w-full rounded-lg" />
              <Skeleton className="h-4 w-3/4 rounded" />
              <Skeleton className="h-3 w-1/2 rounded" />
            </div>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-2.5 rounded-xl border border-slate-200/80 bg-white p-3">
              <Skeleton className="aspect-[4/3] w-full rounded-lg" />
              <Skeleton className="h-4 w-2/3 rounded" />
              <Skeleton className="h-3.5 w-1/3 rounded" />
            </div>
          ))}
        </div>
      </Container>
    </div>
  );
}
