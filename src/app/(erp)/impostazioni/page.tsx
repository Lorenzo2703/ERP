import Link from "next/link";
import { ClipboardList, Users } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { title: "Impostazioni" };

export default async function SettingsPage() {
  const user = await requireUser();
  return <>
    <div><h1 className="text-2xl font-semibold tracking-tight">Impostazioni</h1><p className="mt-1 text-sm text-muted-foreground">Il tuo account, gli utenti della piattaforma e il registro delle operazioni.</p></div>
    <section aria-labelledby="account-title">
      <Card className="shadow-none">
        <CardHeader><CardTitle id="account-title">Account</CardTitle><CardDescription>Utente attualmente collegato e permessi di accesso.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0"><dt className="text-sm text-muted-foreground">Utente collegato</dt><dd className="mt-1 break-words text-sm font-medium">{user.username}</dd></div>
            <div><dt className="text-sm text-muted-foreground">Permessi</dt><dd className="mt-1 text-sm font-medium">Amministratore</dd></div>
          </dl>
          <p className="text-sm text-muted-foreground">Hai pieni permessi: puoi gestire il magazzino, aggiungere altri amministratori e consultare il registro attività.</p>
        </CardContent>
      </Card>
    </section>
    <div className="grid gap-6 sm:grid-cols-2">
      <Card className="shadow-none">
        <CardHeader><CardTitle className="flex items-center gap-2"><Users className="size-4" />Utenti</CardTitle><CardDescription>Consulta gli account autorizzati e aggiungi altri amministratori.</CardDescription></CardHeader>
        <CardContent><Button asChild variant="outline"><Link href="/utenti">Gestisci utenti</Link></Button></CardContent>
      </Card>
      <Card className="shadow-none">
        <CardHeader><CardTitle className="flex items-center gap-2"><ClipboardList className="size-4" />Registro attività</CardTitle><CardDescription>Controlla chi ha eseguito le operazioni e quando.</CardDescription></CardHeader>
        <CardContent><Button asChild variant="outline"><Link href="/attivita">Apri registro attività</Link></Button></CardContent>
      </Card>
    </div>
  </>;
}
