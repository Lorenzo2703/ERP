"use client";

import { useState } from "react";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useInventory } from "./inventory-provider";
import { StockBadge } from "./stock-badge";
import { euros, quantity } from "@/lib/numbers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PhoneScannerPanel } from "./phone-scanner-panel";

export function Catalog() {
  const { articles, openArticle, openMovement, archive } = useInventory();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("*");
  const [onlyLow, setOnlyLow] = useState(false);
  const categories = [...new Set(articles.map((article) => article.categoria))].sort((a, b) => a.localeCompare(b, "it"));
  const term = search.trim().toLocaleLowerCase("it");
  const filtered = articles.filter((article) =>
    (article.nome.toLocaleLowerCase("it").includes(term) || article.codice.toLocaleLowerCase("it").includes(term) || article.barcode?.toLocaleLowerCase("it").includes(term)) &&
    (category === "*" || article.categoria === category) &&
    (!onlyLow || article.quantita <= article.scortaMinima));
  return <>
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-2xl font-semibold tracking-tight">Articoli</h1><p className="mt-1 text-sm text-muted-foreground">Il catalogo e le giacenze, sempre aggiornati.</p></div>
      <Button onClick={() => openArticle()}><Plus className="size-4" />Nuovo Articolo</Button>
    </div>
    <PhoneScannerPanel />
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative min-w-48 flex-1 sm:max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
        <Input className="pl-9" aria-label="Cerca per nome o SKU" placeholder="Cerca nome, SKU o barcode..." value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <Select value={category} onValueChange={setCategory}>
        <SelectTrigger className="w-48" aria-label="Filtra per categoria"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="*">Tutte le categorie</SelectItem>{categories.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
      </Select>
      <div className="flex items-center gap-2 sm:ml-auto"><Switch id="only-low" checked={onlyLow} onCheckedChange={setOnlyLow} /><Label htmlFor="only-low">Solo sotto scorta</Label></div>
    </div>
    <div className="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader><TableRow className="bg-muted/40">
          <TableHead className="pl-5">Articolo</TableHead><TableHead>Categoria</TableHead><TableHead className="text-right">Giacenza</TableHead>
          <TableHead className="text-right">Scorta minima</TableHead><TableHead className="text-right">Prezzo</TableHead><TableHead>Stato</TableHead><TableHead className="pr-5 text-right">Azioni</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {filtered.map((article) => <TableRow key={article.id}>
            <TableCell className="pl-5"><div className="font-medium">{article.nome}</div><div className="mt-1 font-mono text-xs text-muted-foreground">{article.codice}</div>{article.barcode && <div className="mt-1 font-mono text-xs text-muted-foreground">Barcode: {article.barcode}</div>}</TableCell>
            <TableCell className="text-muted-foreground">{article.categoria}</TableCell>
            <TableCell className="text-right font-medium tabular-nums">{quantity(article.quantita)} <span className="text-xs font-normal text-muted-foreground">{article.unitaMisura}</span></TableCell>
            <TableCell className="text-right tabular-nums text-muted-foreground">{quantity(article.scortaMinima)} {article.unitaMisura}</TableCell>
            <TableCell className="text-right tabular-nums">{euros(article.prezzoUnitario)}</TableCell>
            <TableCell><StockBadge article={article} /></TableCell>
            <TableCell className="pr-5"><div className="flex justify-end gap-1">
              <Button variant="outline" size="sm" onClick={() => openMovement(article, "CARICO")}>+ Carico</Button>
              <Button variant="outline" size="sm" onClick={() => openMovement(article, "SCARICO")}>- Scarico</Button>
              <Button variant="ghost" size="icon-sm" aria-label={`Modifica ${article.nome}`} onClick={() => openArticle(article)}><Pencil className="size-3.5" /></Button>
              <Button variant="ghost" size="icon-sm" aria-label={`Elimina ${article.nome}`} onClick={() => archive(article)}><Trash2 className="size-3.5 text-muted-foreground" /></Button>
            </div></TableCell>
          </TableRow>)}
          {!filtered.length && <TableRow><TableCell colSpan={7} className="h-36 text-center text-muted-foreground">{articles.length ? "Nessun articolo corrisponde ai filtri." : "Il catalogo è vuoto. Aggiungi il tuo primo articolo."}</TableCell></TableRow>}
        </TableBody>
      </Table>
      <div className="border-t bg-muted/20 px-5 py-3 text-xs text-muted-foreground">{filtered.length} di {articles.length} articoli</div>
    </div>
  </>;
}
