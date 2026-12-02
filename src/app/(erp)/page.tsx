import Link from "next/link";
import { ArrowRight, Boxes, CircleDollarSign, Package, TriangleAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { DashboardAlerts } from "@/components/dashboard-alerts";
import { MovementsTable } from "@/components/movements-table";
import { getArticles, getMovements, movementDto } from "@/lib/queries";
import { euros, inventoryValue, quantity } from "@/lib/numbers";

export default async function Overview() {
  const [articles, movements] = await Promise.all([getArticles(), getMovements(10)]);
  const low = articles.filter((article) => article.quantitaMilli <= article.scortaMinimaMilli).length;
  const cards = [
    { title: "Articoli Totali", value: quantity(articles.length), icon: Package, note: "Articoli attivi nel catalogo" },
    { title: "Unità in Magazzino", value: quantity(articles.reduce((sum, article) => sum + article.quantitaMilli, 0) / 1000), icon: Boxes, note: "Totale aggregato di pz, kg, lt e conf" },
    { title: "Articoli Sotto Scorta", value: quantity(low), icon: TriangleAlert, note: low ? "Da rifornire con priorità" : "Tutte le scorte sono in ordine", highlight: low > 0 },
    { title: "Valore Stimato Magazzino", value: euros(inventoryValue(articles)), icon: CircleDollarSign, note: "Giacenze × prezzi unitari" },
  ];
  return <>
    <div><p className="mb-2 text-xs font-medium uppercase tracking-widest text-muted-foreground">Il tuo magazzino, in breve</p><h1 className="text-2xl font-semibold tracking-tight">Panoramica</h1><p className="mt-1 text-sm text-muted-foreground">Tutto quello che serve per iniziare la giornata.</p></div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(({ title, value, icon: Icon, note, highlight }) => <Card key={title} className={`shadow-none ${highlight ? "border-warning-foreground/20" : ""}`}>
        <CardContent className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-2"><h2 className="text-xs font-medium text-muted-foreground">{title}</h2><Icon className={`size-4 ${highlight ? "text-warning-foreground" : "text-muted-foreground"}`} /></div>
          <p className={`text-2xl font-semibold tracking-tight tabular-nums ${highlight ? "text-warning-foreground" : ""}`}>{value}</p>
          <p className="text-xs text-muted-foreground">{note}</p>
        </CardContent>
      </Card>)}
    </div>
    <DashboardAlerts />
    <section className="space-y-4">
      <div className="flex items-center justify-between"><div><h2 className="text-base font-semibold">Ultimi 10 Movimenti</h2><p className="mt-1 text-xs text-muted-foreground">Le operazioni più recenti del negozio.</p></div>
        <Link href="/movimenti" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">Vedi tutti<ArrowRight className="size-3" /></Link>
      </div>
      <MovementsTable movements={movements.map(movementDto)} compact />
    </section>
  </>;
}
