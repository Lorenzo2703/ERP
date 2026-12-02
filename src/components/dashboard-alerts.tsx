"use client";

import { TriangleAlert } from "lucide-react";
import { useInventory } from "./inventory-provider";
import { StockBadge } from "./stock-badge";
import { quantity } from "@/lib/numbers";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export function DashboardAlerts() {
  const { articles, openMovement } = useInventory();
  const critical = articles.filter((article) => article.quantita <= article.scortaMinima)
    .sort((a, b) => a.quantita - b.quantita);
  if (!critical.length) return null;
  return <Alert className="border-warning-foreground/20 bg-warning/50 text-warning-foreground">
    <TriangleAlert className="size-4" />
    <AlertTitle>Alert Scorte Basse</AlertTitle>
    <AlertDescription className="mt-2 block">
      <p className="mb-4 text-sm text-muted-foreground">{critical.length} articoli hanno raggiunto la scorta minima. Dai priorità al rifornimento.</p>
      <div className="divide-y divide-warning-foreground/20">
        {critical.map((article) => <div className="flex flex-wrap items-center justify-between gap-3 py-3" key={article.id}>
          <div className="space-y-1"><div className="flex flex-wrap items-center gap-2"><span className="font-medium text-foreground">{article.nome}</span><StockBadge article={article} /></div>
            <p className="text-xs text-muted-foreground">{article.codice} · Giacenza: {quantity(article.quantita)} {article.unitaMisura} · Minimo: {quantity(article.scortaMinima)} {article.unitaMisura}</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => openMovement(article, "CARICO")}>Rifornisci ora</Button>
        </div>)}
      </div>
    </AlertDescription>
  </Alert>;
}
