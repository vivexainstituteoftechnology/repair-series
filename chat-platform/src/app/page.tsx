import { ChatWorkspace } from "@/components/chat-workspace";

type PageProps = {
  searchParams: Promise<{
    sso?: string;
    bookingId?: string;
    type?: string;
    category?: string;
    embedded?: string;
    scope?: string;
  }>;
};

export default async function ChatHomePage({ searchParams }: PageProps) {
  const sp = await searchParams;
  return (
    <main className="px-2 sm:px-4">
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
        embedded={sp.embedded === "1"}
        supportConsole={sp.scope === "support_console"}
      />
    </main>
  );
}
