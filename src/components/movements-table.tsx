import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { quantity } from "@/lib/numbers";
import type { Movement } from "@/lib/queries";

export function MovementsTable({ movements, compact = false }: { movements: Movement[]; compact?: boolean }) {
  return <div className="overflow-hidden rounded-lg border">
    <Table>
      <TableHeader><TableRow className="bg-muted/40"><TableHead className="pl-5">Articolo</TableHead><TableHead>Tipo</TableHead><TableHead className="text-right">Quantità</TableHead>
        {!compact && <TableHead className="text-right">Giacenza dopo</TableHead>}<TableHead>Causale / Nota</TableHead><TableHead className="pr-5 text-right">Data</TableHead>
      </TableRow></TableHeader>
      <TableBody>
        {movements.map((movement) => <TableRow key={movement.id}>
          <TableCell className="pl-5"><div className="flex items-center gap-2 font-medium">{movement.nome}{movement.archiviato && <Badge variant="outline">Archiviato</Badge>}</div><div className="mt-1 font-mono text-xs text-muted-foreground">{movement.codice}</div></TableCell>
          <TableCell><Badge variant="secondary" className={movement.tipo === "SCARICO" ? "text-muted-foreground" : undefined}>
            {movement.tipo === "CARICO" ? <ArrowDownLeft className="size-3" /> : <ArrowUpRight className="size-3" />}{movement.tipo === "CARICO" ? "Carico" : "Scarico"}
          </Badge></TableCell>
          <TableCell className="text-right font-medium tabular-nums">{movement.tipo === "CARICO" ? "+" : "-"}{quantity(movement.quantita)} <span className="text-xs font-normal text-muted-foreground">{movement.unitaMisura}</span></TableCell>
          {!compact && <TableCell className="text-right tabular-nums">{quantity(movement.giacenzaRisultante)} {movement.unitaMisura}</TableCell>}
          <TableCell className="max-w-64 truncate text-muted-foreground" title={movement.nota ?? undefined}>{movement.nota || "—"}</TableCell>
          <TableCell className="pr-5 text-right text-xs tabular-nums text-muted-foreground">{new Intl.DateTimeFormat("it-IT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Rome" }).format(new Date(movement.createdAt))}</TableCell>
        </TableRow>)}
        {!movements.length && <TableRow><TableCell colSpan={compact ? 5 : 6} className="h-32 text-center text-muted-foreground">Nessun movimento registrato.</TableCell></TableRow>}
      </TableBody>
    </Table>
  </div>;
}
