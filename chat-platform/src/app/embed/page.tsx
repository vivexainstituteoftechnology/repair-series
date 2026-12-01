import { ChatWorkspace } from "@/components/chat-workspace";

type PageProps = {
  searchParams: Promise<{
    sso?: string;
    bookingId?: string;
    type?: string;
    category?: string;
  }>;
};

export default async function EmbeddedChatPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  return (
    <ChatWorkspace
      ssoAssertion={sp.sso}
      initialBookingId={sp.bookingId}
      initialType={
        sp.type === "partner_support"
          ? "partner_support"
          : sp.type === "customer_support"
            ? "customer_support"
            : sp.type === "booking"
              ? "booking"
              : undefined
      }
      initialCategory={sp.category}
      embedded
    />
  );
}
