import { MobileBarcodeScanner } from "@/components/mobile-barcode-scanner";

export const metadata = { title: "Scanner telefono", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function ScannerPage() {
  return <main className="mx-auto min-h-screen max-w-lg space-y-6 p-5 py-8">
    <div><h1 className="text-xl font-semibold">Scanner magazzino</h1><p className="mt-2 text-sm text-muted-foreground">Invia i codici al computer. Lì confermerai articolo e quantità.</p></div>
    <p className="text-xs text-muted-foreground">Non serve accedere: usa il QR temporaneo del computer. Il collegamento consente solo di inviare codici, non di accedere al magazzino. Non condividerlo.</p>
    <MobileBarcodeScanner />
  </main>;
}
