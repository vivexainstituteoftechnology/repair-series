import { Container } from "@/components/container";
import {
  Skeleton,
  SkeletonHeroMarketplace,
  SkeletonSection,
} from "@/components/ui/skeleton";

export default function HomeLoading() {
  return (
    <div className="min-h-[80vh] bg-[#F8F6F4] pb-12">
      {/* Mobile hero banner placeholder */}
      <div className="md:hidden px-3 pt-2">
        <Skeleton className="h-56 w-full rounded-b-3xl rounded-t-xl" />
        <div className="mt-4 grid grid-cols-4 gap-2.5 px-1">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex flex-col items-center gap-1.5">
              <Skeleton className="size-16 w-full rounded-xl" />
              <Skeleton className="h-3 w-12 rounded" />
            </div>
          ))}
        </div>
      </div>

      {/* Desktop hero marketplace skeleton */}
      <Container>
        <div className="hidden md:block">
          <SkeletonHeroMarketplace />
        </div>
        <div className="mt-6">
          <SkeletonSection cardCount={3} />
        </div>
      </Container>
    </div>
  );
}
