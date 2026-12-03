import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { activityLabels, getActivity } from "@/lib/activity";

export const metadata = { title: "Registro attività" };

export default async function ActivityPage() {
  const rows = await getActivity();
  const dateFormat = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", dateStyle: "short", timeStyle: "medium" });
  return <>
    <div><Button asChild variant="ghost" size="sm"><Link href="/impostazioni"><ArrowLeft className="size-4" />Impostazioni</Link></Button></div>
    <div><h1 className="text-2xl font-semibold tracking-tight">Registro attività</h1><p className="mt-1 text-sm text-muted-foreground">Chi ha fatto cosa e quando. Ultime 200 operazioni, dalla più recente.</p></div>
    <div className="overflow-hidden rounded-lg border"><Table>
      <TableHeader><TableRow><TableHead>Data (Europe/Rome)</TableHead><TableHead>Utente</TableHead><TableHead>Operazione</TableHead><TableHead>Dettagli</TableHead></TableRow></TableHeader>
      <TableBody>
        {rows.map((row) => <TableRow key={row.id}><TableCell className="whitespace-nowrap tabular-nums">{dateFormat.format(new Date(row.createdAt))}</TableCell><TableCell>{row.username}</TableCell><TableCell>{activityLabels[row.azione] ?? row.azione}</TableCell><TableCell className="whitespace-normal break-words">{row.dettagli}</TableCell></TableRow>)}
        {!rows.length && <TableRow><TableCell colSpan={4} className="h-32 text-center text-muted-foreground">Nessuna attività registrata.</TableCell></TableRow>}
      </TableBody>
    </Table></div>
    <p className="text-xs text-muted-foreground">Il registro parte dall’attivazione della migrazione: le operazioni precedenti non sono attribuibili retroattivamente. “Sistema” indica operazioni di seed o importazione senza un utente autenticato. Gli accessi registrati sono quelli riusciti dall’app; un’uscita richiesta non equivale alla scadenza automatica di una sessione.</p>
  </>;
}
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
