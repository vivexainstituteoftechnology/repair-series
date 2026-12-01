import { ChatWorkspace } from "@/components/chat-workspace";

type PageProps = {
  searchParams: Promise<{ sso?: string; bookingId?: string; category?: string }>;
};

export default async function SupportConsolePage({ searchParams }: PageProps) {
  const sp = await searchParams;
  return (
    <main className="px-2 sm:px-4">
      <ChatWorkspace
        ssoAssertion={sp.sso}
        initialBookingId={sp.bookingId}
        initialCategory={sp.category}
        supportConsole
      />
    </main>
  );
}
