import { NewMovementButton } from "@/components/new-movement-button";
import { MovementsTable } from "@/components/movements-table";
import { getMovements, movementDto } from "@/lib/queries";

export const metadata = { title: "Movimenti" };
export default async function MovementsPage() {
  const movements = await getMovements();
  return <>
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-2xl font-semibold tracking-tight">Movimenti</h1><p className="mt-1 text-sm text-muted-foreground">Ogni carico, scarico e rettifica. Nessuna giacenza senza storia.</p></div><NewMovementButton />
    </div>
    <MovementsTable movements={movements.map(movementDto)} />
    <p className="text-xs text-muted-foreground">{movements.length} movimenti registrati · Lo storico include gli articoli archiviati.</p>
  </>;
}
