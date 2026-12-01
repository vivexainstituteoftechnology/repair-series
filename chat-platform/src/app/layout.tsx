import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Repair Series Chat & Support Platform",
  description:
    "Dedicated real-time customer-partner messaging and support ticket platform for Repair Series.",
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F8F6F4] text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
