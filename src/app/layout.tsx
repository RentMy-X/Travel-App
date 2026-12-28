import type { Metadata, Viewport } from "next";
import "./globals.css";
import BetaBar from "@/components/BetaBar";
import BottomNav from "@/components/BottomNav";
import Nudge from "@/components/Nudge";
import Working from "@/components/Working";
import { Suspense } from "react";
import TipHost from "@/components/TipHost";
import { MarkOpened } from "@/components/OpenToday";
import { ConfirmHost } from "@/components/Confirm";

export const metadata: Metadata = {
  title: "Trips",
  description: "Personal trip planner: packing, clothing, fuel stops",
  appleWebApp: { capable: true, title: "Trips", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#ea580c", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-ZA">
      <body className="min-h-dvh pb-28 antialiased"><BetaBar />{children}<BottomNav /><Nudge /><Suspense><Working /></Suspense><TipHost /><MarkOpened /><ConfirmHost /></body>
    </html>
  );
}
