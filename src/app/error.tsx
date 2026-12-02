"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error("Caricamento pagina non riuscito:", error.digest ?? error.name); }, [error]);
  return <div className="mx-auto max-w-md space-y-4 p-8">
    <h1 className="text-xl font-semibold">Impossibile caricare i dati</h1>
    <p className="text-sm text-muted-foreground">Controlla che il database sia inizializzato e riprova. Nessuna operazione fallita viene confermata come salvata.</p>
    <Button onClick={reset}>Riprova</Button>
  </div>;
}
