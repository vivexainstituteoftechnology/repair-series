import { Container } from "@/components/container";
import { Skeleton, SkeletonCheckoutSummary } from "@/components/ui/skeleton";

export default function CheckoutLoading() {
  return (
    <div className="min-h-[80vh] bg-[#F8F6F4] py-6 md:py-10">
      <Container className="max-w-xl space-y-4">
        <div className="flex items-center gap-3">
          <Skeleton className="size-9 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-20 rounded" />
            <Skeleton className="h-5 w-44 rounded" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Skeleton className="h-8 rounded-lg" />
          <Skeleton className="h-8 rounded-lg" />
          <Skeleton className="h-8 rounded-lg" />
        </div>
        <SkeletonCheckoutSummary />
      </Container>
    </div>
  );
}
