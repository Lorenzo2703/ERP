import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AddUserForm } from "@/components/add-user-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getUsers } from "@/lib/activity";
import { useSupabase } from "@/lib/backend";

export const metadata = { title: "Utenti" };

export default async function UsersPage() {
  const users = await getUsers();
  return <>
    <div><Button asChild variant="ghost" size="sm"><Link href="/impostazioni"><ArrowLeft className="size-4" />Impostazioni</Link></Button></div>
    <div><h1 className="text-2xl font-semibold tracking-tight">Utenti</h1><p className="mt-1 text-sm text-muted-foreground">Account personali per sapere chi esegue ogni operazione. Tutti gli utenti hanno gli stessi permessi amministrativi.</p></div>
    <Card className="shadow-none">
      <CardHeader><CardTitle>Aggiungi amministratore</CardTitle><CardDescription>{useSupabase
        ? "Prima crea un account email/password confermato nel pannello Supabase, Authentication → Users → Add user. Poi copia qui il suo UUID per autorizzarlo. Le registrazioni pubbliche restano disabilitate."
        : "Crea credenziali personali. La password deve contenere da 12 a 128 caratteri; non viene salvata in chiaro."}</CardDescription></CardHeader>
      <CardContent><AddUserForm cloud={useSupabase} /></CardContent>
    </Card>
    <div className="overflow-hidden rounded-lg border"><Table>
      <TableHeader><TableRow><TableHead>Utente</TableHead><TableHead>Permessi</TableHead></TableRow></TableHeader>
      <TableBody>{users.map((user) => <TableRow key={user.id}><TableCell>{user.username}</TableCell><TableCell>Amministratore</TableCell></TableRow>)}</TableBody>
    </Table></div>
  </>;
}
