import type { Metadata } from "next";
import { Suspense } from "react";
import { Analytics } from "@vercel/analytics/next";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Magazzino", template: "%s · Magazzino" },
  description: "Il magazzino del tuo negozio, senza complicazioni.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="it"
      suppressHydrationWarning
      className="h-full antialiased"
    >
      <body className="min-h-full">
        <Providers>
          <Suspense fallback={<p role="status" className="p-8 text-sm text-muted-foreground">Caricamento magazzino...</p>}>{children}</Suspense>
        </Providers>
        <Analytics />
      </body>
    </html>
  );
}
