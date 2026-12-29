import { Container } from "@/components/container";
import { Skeleton, SkeletonAvatar } from "@/components/ui/skeleton";

export default function ProfileLoading() {
  return (
    <div className="min-h-[80vh] bg-[#F8F6F4] pb-16 pt-4 md:py-8">
      <Container className="max-w-2xl space-y-4">
        {/* User summary card */}
        <div className="flex items-center gap-4 rounded-xl border border-slate-200/80 bg-white p-5">
          <SkeletonAvatar className="size-16 shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-40 rounded" />
            <Skeleton className="h-3.5 w-32 rounded" />
          </div>
          <Skeleton className="h-8 w-16 rounded-lg" />
        </div>

        {/* Account menu rows */}
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between px-4 py-4">
              <div className="flex items-center gap-3">
                <Skeleton className="size-9 rounded-lg" />
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-32 rounded" />
                  <Skeleton className="h-3 w-48 rounded" />
                </div>
              </div>
              <Skeleton className="size-4 rounded" />
            </div>
          ))}
        </div>
      </Container>
    </div>
  );
}
