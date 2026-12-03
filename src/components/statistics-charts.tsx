"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, Pie, PieChart, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { StatisticsWidgetLayout, type StatisticsWidget } from "@/components/statistics-widget-layout";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { euros, inventoryValue, quantity } from "@/lib/numbers";
import type { Statistics } from "@/lib/statistics";

const movementConfig = {
  carichi: { label: "Carichi", color: "var(--primary)" },
  scarichi: { label: "Scarichi", color: "var(--chart-2)" },
} satisfies ChartConfig;
const categoryConfig = { valore: { label: "Valore stimato", color: "var(--chart-2)" } } satisfies ChartConfig;
const withdrawalValueConfig = { valore: { label: "Valore scarichi stimato", color: "var(--chart-3)" } } satisfies ChartConfig;
const productConfig = { quantita: { label: "Quantità scaricata", color: "var(--chart-1)" } } satisfies ChartConfig;
const categoryCountConfig = {
  articoli: { label: "Articoli", color: "var(--chart-1)" },
  critici: { label: "Sotto scorta", color: "var(--destructive)" },
} satisfies ChartConfig;
const stockConfig = {
  articoli: { label: "Articoli" },
  disponibili: { label: "Disponibile", color: "var(--chart-2)" },
  bassi: { label: "Scorta bassa", color: "var(--warning-foreground)" },
  esauriti: { label: "Esaurito", color: "var(--destructive)" },
} satisfies ChartConfig;

function shortDate(day: string) {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}`;
}

function EmptyChart({ children }: { children: React.ReactNode }) {
  return <div className="flex h-64 items-center justify-center px-6 text-center text-sm text-muted-foreground">{children}</div>;
}

export function StatisticsCharts({ statistics }: { statistics: Statistics }) {
  const [period, setPeriod] = useState("30");
  const daily = statistics.daily.slice(-Number(period));
  const startIndex = statistics.daily.length - daily.length;
  const products = statistics.products.map((product) => ({
    ...product,
    scarichiMilli: product.scarichiMilli.slice(startIndex).reduce((sum, value) => sum + value, 0),
  }));
  const soldProducts = products.filter((product) => product.scarichiMilli > 0);
  const topProducts = [...soldProducts].sort((a, b) => b.scarichiMilli - a.scarichiMilli || a.nome.localeCompare(b.nome, "it")).slice(0, 5);
  const leastProducts = products.filter((product) => product.attivo)
    .sort((a, b) => a.scarichiMilli - b.scarichiMilli || a.nome.localeCompare(b.nome, "it")).slice(0, 5);
  const withdrawalCategories = [...products.reduce((groups, product) => {
    if (product.scarichiMilli > 0) {
      const rows = groups.get(product.categoria) ?? [];
      rows.push({ quantitaMilli: product.scarichiMilli, prezzoUnitarioCentesimi: product.prezzoUnitarioCentesimi });
      groups.set(product.categoria, rows);
    }
    return groups;
  }, new Map<string, { quantitaMilli: number; prezzoUnitarioCentesimi: number }[]>())]
    .map(([categoria, rows]) => ({ categoria, valore: inventoryValue(rows) }))
    .sort((a, b) => b.valore - a.valore || a.categoria.localeCompare(b.categoria, "it"));
  const totalWithdrawalValue = inventoryValue(products.map((product) => ({
    quantitaMilli: product.scarichiMilli,
    prezzoUnitarioCentesimi: product.prezzoUnitarioCentesimi,
  })));
  const totals = daily.reduce((sum, day) => ({ carichi: sum.carichi + day.carichi, scarichi: sum.scarichi + day.scarichi }), { carichi: 0, scarichi: 0 });
  const critical = statistics.stock[1].articoli + statistics.stock[2].articoli;
  const hasMovements = totals.carichi + totals.scarichi > 0;
  const hasValue = statistics.categories.some((category) => category.valore > 0);
  const categoryHeight = Math.max(256, statistics.categories.length * 38);
  const withdrawalCategoryHeight = Math.max(256, withdrawalCategories.length * 38);
  const categoryCountHeight = Math.max(256, statistics.categoryCounts.length * 38);

  function rankedProductsCard(title: string, rows: typeof topProducts, sort: string, note: string) {
    return <Card className="min-w-0 shadow-none">
      <CardHeader><CardTitle>{title}</CardTitle><CardDescription>Quantità nel periodo selezionato, ordinata dal {sort} al {sort === "maggiore" ? "minore" : "maggiore"}. {note}</CardDescription></CardHeader>
      <CardContent className="min-w-0 space-y-4">
        {rows.length ? <>
          <ChartContainer config={productConfig} className="h-72 w-full" aria-label={`${title} per quantità`}>
            <BarChart accessibilityLayer data={rows} layout="vertical" margin={{ left: 0, right: 12 }}>
              <CartesianGrid horizontal={false} />
              <XAxis type="number" tickLine={false} axisLine={false} tickFormatter={(value: number) => new Intl.NumberFormat("it-IT", { notation: "compact", maximumFractionDigits: 1 }).format(value / 1000)} />
              <YAxis type="category" dataKey="nome" tickLine={false} axisLine={false} width={105} tickFormatter={(value: string) => value.length > 17 ? `${value.slice(0, 16)}…` : value} />
              <ChartTooltip content={<ChartTooltipContent formatter={(value, _name, item) => <span className="font-medium tabular-nums">{typeof value === "number" ? `${quantity(value / 1000)} ${item.payload.unitaMisura}` : value}</span>} />} />
              <Bar dataKey="scarichiMilli" name="quantita" fill="var(--color-quantita)" radius={[0, 4, 4, 0]} isAnimationActive={false} />
            </BarChart>
          </ChartContainer>
          <Table><TableHeader><TableRow><TableHead>Prodotto</TableHead><TableHead>Categoria</TableHead><TableHead className="text-right">Quantità</TableHead></TableRow></TableHeader>
            <TableBody>{rows.map((row) => <TableRow key={row.id}><TableCell className="whitespace-normal break-words">{row.nome}</TableCell><TableCell className="whitespace-normal break-words">{row.categoria}</TableCell><TableCell className="text-right tabular-nums">{quantity(row.scarichiMilli / 1000)} {row.unitaMisura}</TableCell></TableRow>)}</TableBody>
          </Table>
        </> : <EmptyChart>Nessuno scarico nel periodo selezionato.</EmptyChart>}
      </CardContent>
    </Card>;
  }

  const widgets: StatisticsWidget[] = [
    {
      id: "summary",
      title: "Indicatori principali",
      wide: true,
      content: <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[
          ["Valore attuale", euros(statistics.totalValue), "Giacenze attuali × prezzo unitario"],
          ["Articoli critici", `${critical} / ${statistics.totalArticles}`, "Sotto scorta o esauriti"],
          ["Carichi nel periodo", quantity(totals.carichi), "Numero di operazioni"],
          ["Scarichi nel periodo", quantity(totals.scarichi), "Numero di operazioni"],
          ["Valore scarichi stimato", euros(totalWithdrawalValue), "Prezzo attuale; non è il fatturato"],
          ["Fabbisogno riordini", euros(statistics.reorderValue), "Per tornare alle scorte minime"],
        ].map(([label, value, note]) => <Card key={label} className="shadow-none"><CardContent className="space-y-3 p-5">
          <h2 className="text-xs font-medium text-muted-foreground">{label}</h2>
          <p className="text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
          <p className="text-xs text-muted-foreground">{note}</p>
        </CardContent></Card>)}
      </div>,
    },
    {
      id: "movements",
      title: "Andamento dei movimenti",
      wide: true,
      content: <Card className="min-w-0 shadow-none">
        <CardHeader><CardTitle>Andamento dei movimenti</CardTitle><CardDescription>Numero giornaliero di carichi e scarichi, inclusi carichi iniziali, rettifiche e articoli archiviati. Giorni nel fuso Europe/Rome.</CardDescription></CardHeader>
        <CardContent className="min-w-0 space-y-4">
          {hasMovements ? <ChartContainer config={movementConfig} className="h-72 w-full" aria-label="Grafico giornaliero di carichi e scarichi">
            <LineChart accessibilityLayer data={daily} margin={{ left: 0, right: 12, top: 12, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="giorno" tickFormatter={shortDate} tickLine={false} axisLine={false} minTickGap={25} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={(_, payload) => {
                const day = payload[0]?.payload?.giorno;
                return typeof day === "string" ? `${shortDate(day)}/${day.slice(0, 4)}` : "";
              }} />} />
              <Line dataKey="carichi" name="carichi" stroke="var(--color-carichi)" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line dataKey="scarichi" name="scarichi" stroke="var(--color-scarichi)" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
            </LineChart>
          </ChartContainer> : <EmptyChart>Nessun movimento negli ultimi {period} giorni.</EmptyChart>}
          <div className="flex justify-center gap-6 text-xs text-muted-foreground">
            <span className="flex items-center gap-2"><span className="h-0.5 w-5 bg-primary" />Carichi</span>
            <span className="flex items-center gap-2"><span className="w-5 border-t-2 border-dashed border-chart-2" />Scarichi</span>
          </div>
          <details className="text-xs">
            <summary className="cursor-pointer text-muted-foreground">Mostra dati dei movimenti</summary>
            <Table className="mt-3"><TableHeader><TableRow><TableHead>Giorno</TableHead><TableHead>Carichi</TableHead><TableHead>Scarichi</TableHead></TableRow></TableHeader>
              <TableBody>{daily.map((day) => <TableRow key={day.giorno}><TableCell>{shortDate(day.giorno)}/{day.giorno.slice(0, 4)}</TableCell><TableCell>{day.carichi}</TableCell><TableCell>{day.scarichi}</TableCell></TableRow>)}</TableBody>
            </Table>
          </details>
        </CardContent>
      </Card>,
    },
    {
      id: "reorders",
      title: "Riordini consigliati",
      content: <Card className="min-w-0 shadow-none">
        <CardHeader><CardTitle>Riordini consigliati</CardTitle><CardDescription>Quantità necessaria per raggiungere la scorta minima. Valore calcolato ai prezzi unitari correnti.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-2xl font-semibold tabular-nums">{euros(statistics.reorderValue)} <span className="text-sm font-normal text-muted-foreground">stimati</span></p>
          {statistics.reorderArticles.length ? <Table><TableHeader><TableRow><TableHead>Prodotto</TableHead><TableHead>Giacenza</TableHead><TableHead className="text-right">Da ordinare</TableHead></TableRow></TableHeader>
            <TableBody>{statistics.reorderArticles.slice(0, 8).map((article) => <TableRow key={article.id}>
              <TableCell className="whitespace-normal break-words"><span className="font-medium">{article.nome}</span><span className="block text-xs text-muted-foreground">{article.codice} · {article.categoria}</span></TableCell>
              <TableCell className="whitespace-nowrap tabular-nums">{quantity(article.quantitaMilli / 1000)} / {quantity(article.scortaMinimaMilli / 1000)} {article.unitaMisura}</TableCell>
              <TableCell className="text-right tabular-nums">{article.daOrdinareMilli ? `${quantity(article.daOrdinareMilli / 1000)} ${article.unitaMisura}` : "Definisci scorta minima"}</TableCell>
            </TableRow>)}</TableBody>
          </Table> : <EmptyChart>Nessun articolo sotto la scorta minima.</EmptyChart>}
          {statistics.reorderArticles.length > 8 && <p className="text-xs text-muted-foreground">Mostrati 8 di {statistics.reorderArticles.length} articoli critici.</p>}
        </CardContent>
      </Card>,
    },
    {
      id: "withdrawals-by-category",
      title: "Scarichi per categoria",
      content: <Card className="min-w-0 shadow-none">
        <CardHeader><CardTitle>Valore stimato degli scarichi per categoria</CardTitle><CardDescription>Quantità scaricate × prezzo unitario attuale. Include tutti gli scarichi, non solo le vendite, e non rappresenta il fatturato.</CardDescription></CardHeader>
        <CardContent className="min-w-0 space-y-4">
          {withdrawalCategories.length ? <ChartContainer config={withdrawalValueConfig} className="w-full" style={{ height: withdrawalCategoryHeight }} aria-label="Valore stimato degli scarichi per categoria">
            <BarChart accessibilityLayer data={withdrawalCategories} layout="vertical" margin={{ left: 0, right: 12 }}>
              <CartesianGrid horizontal={false} />
              <XAxis type="number" tickLine={false} axisLine={false} tickFormatter={(value: number) => new Intl.NumberFormat("it-IT", { notation: "compact", maximumFractionDigits: 1 }).format(value)} />
              <YAxis type="category" dataKey="categoria" tickLine={false} axisLine={false} width={105} tickFormatter={(value: string) => value.length > 17 ? `${value.slice(0, 16)}…` : value} />
              <ChartTooltip content={<ChartTooltipContent formatter={(value) => <span className="font-medium tabular-nums">{typeof value === "number" ? euros(value) : value}</span>} />} />
              <Bar dataKey="valore" fill="var(--color-valore)" radius={[0, 4, 4, 0]} isAnimationActive={false} />
            </BarChart>
          </ChartContainer> : <EmptyChart>Nessuno scarico nel periodo selezionato.</EmptyChart>}
          {withdrawalCategories.length > 0 && <details className="text-xs">
            <summary className="cursor-pointer text-muted-foreground">Mostra valore stimato per categoria</summary>
            <Table className="mt-3"><TableHeader><TableRow><TableHead>Categoria</TableHead><TableHead className="text-right">Valore stimato</TableHead></TableRow></TableHeader>
              <TableBody>{withdrawalCategories.map((row) => <TableRow key={row.categoria}><TableCell className="whitespace-normal break-words">{row.categoria}</TableCell><TableCell className="text-right">{euros(row.valore)}</TableCell></TableRow>)}</TableBody>
            </Table>
          </details>}
        </CardContent>
      </Card>,
    },
    {
      id: "top-products",
      title: "Prodotti più scaricati",
      content: rankedProductsCard("Prodotti più scaricati", topProducts, "maggiore", "Sono inclusi i prodotti con almeno uno scarico."),
    },
    {
      id: "least-products",
      title: "Prodotti meno scaricati",
      content: rankedProductsCard("Prodotti meno scaricati", leastProducts, "minore", "Sono inclusi anche i prodotti attivi senza scarichi."),
    },
    {
      id: "category-stock-value",
      title: "Valore attuale per categoria",
      content: <Card className="min-w-0 shadow-none">
        <CardHeader><CardTitle>Valore per categoria</CardTitle><CardDescription>Giacenze attuali × prezzi unitari, in euro. Non rappresenta il fatturato.</CardDescription></CardHeader>
        <CardContent className="min-w-0 space-y-4">
          {hasValue ? <ChartContainer config={categoryConfig} className="w-full" style={{ height: categoryHeight }} aria-label="Grafico del valore attuale per categoria">
            <BarChart accessibilityLayer data={statistics.categories} layout="vertical" margin={{ left: 0, right: 12 }}>
              <CartesianGrid horizontal={false} />
              <XAxis type="number" tickLine={false} axisLine={false} tickFormatter={(value: number) => new Intl.NumberFormat("it-IT", { notation: "compact", maximumFractionDigits: 1 }).format(value)} />
              <YAxis type="category" dataKey="categoria" tickLine={false} axisLine={false} width={105} tickFormatter={(value: string) => value.length > 17 ? `${value.slice(0, 16)}…` : value} />
              <ChartTooltip content={<ChartTooltipContent formatter={(value) => <span className="font-medium tabular-nums">{typeof value === "number" ? euros(value) : value}</span>} />} />
              <Bar dataKey="valore" fill="var(--color-valore)" radius={[0, 4, 4, 0]} isAnimationActive={false} />
            </BarChart>
          </ChartContainer> : <EmptyChart>{statistics.totalArticles ? "Il valore attuale del magazzino è zero." : "Nessun articolo attivo da analizzare."}</EmptyChart>}
          {statistics.categories.length > 0 && <details className="text-xs">
            <summary className="cursor-pointer text-muted-foreground">Mostra valori per categoria</summary>
            <Table className="mt-3"><TableHeader><TableRow><TableHead>Categoria</TableHead><TableHead className="text-right">Valore</TableHead></TableRow></TableHeader>
              <TableBody>{statistics.categories.map((row) => <TableRow key={row.categoria}><TableCell className="whitespace-normal break-words">{row.categoria}</TableCell><TableCell className="text-right">{euros(row.valore)}</TableCell></TableRow>)}</TableBody>
            </Table>
          </details>}
        </CardContent>
      </Card>,
    },
    {
      id: "category-counts",
      title: "Articoli e criticità per categoria",
      content: <Card className="min-w-0 shadow-none">
        <CardHeader><CardTitle>Articoli e criticità per categoria</CardTitle><CardDescription>Numero di articoli attivi e quanti sono sotto scorta minima o esauriti.</CardDescription></CardHeader>
        <CardContent className="min-w-0 space-y-4">
          {statistics.categoryCounts.length ? <ChartContainer config={categoryCountConfig} className="w-full" style={{ height: categoryCountHeight }} aria-label="Conteggio articoli attivi e critici per categoria">
            <BarChart accessibilityLayer data={statistics.categoryCounts} layout="vertical" margin={{ left: 0, right: 12 }}>
              <CartesianGrid horizontal={false} />
              <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="categoria" tickLine={false} axisLine={false} width={105} tickFormatter={(value: string) => value.length > 17 ? `${value.slice(0, 16)}…` : value} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="articoli" fill="var(--color-articoli)" radius={[0, 4, 4, 0]} isAnimationActive={false} />
              <Bar dataKey="critici" fill="var(--color-critici)" radius={[0, 4, 4, 0]} isAnimationActive={false} />
            </BarChart>
          </ChartContainer> : <EmptyChart>Nessuna categoria da analizzare.</EmptyChart>}
          <ul className="space-y-2 text-sm">{statistics.categoryCounts.map((row) => <li key={row.categoria} className="flex justify-between gap-3"><span>{row.categoria}</span><span className="tabular-nums">{row.articoli} articoli · {row.critici} critici</span></li>)}</ul>
        </CardContent>
      </Card>,
    },
    {
      id: "stock-status",
      title: "Stato delle scorte",
      content: <Card className="min-w-0 shadow-none">
        <CardHeader><CardTitle>Stato delle scorte</CardTitle><CardDescription>Distribuzione degli articoli attivi. Gli esauriti sono contati separatamente dalle scorte basse.</CardDescription></CardHeader>
        <CardContent className="min-w-0 space-y-4">
          {statistics.totalArticles ? <ChartContainer config={stockConfig} className="mx-auto h-64 w-full" aria-label="Grafico della distribuzione delle scorte">
            <PieChart accessibilityLayer>
              <ChartTooltip content={<ChartTooltipContent nameKey="stato" hideLabel />} />
              <Pie data={statistics.stock.filter((row) => row.articoli > 0)} dataKey="articoli" nameKey="stato" innerRadius={65} outerRadius={100} paddingAngle={3} stroke="var(--background)" isAnimationActive={false} />
            </PieChart>
          </ChartContainer> : <EmptyChart>Nessun articolo attivo da analizzare.</EmptyChart>}
          <ul className="space-y-3" aria-label="Riepilogo stato delle scorte">
            {statistics.stock.map((row) => <li key={row.stato} className="flex items-center justify-between gap-3 text-sm">
              <span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ backgroundColor: stockConfig[row.stato].color }} />{row.nome}</span>
              <span className="tabular-nums">{row.articoli} <span className="text-muted-foreground">({statistics.totalArticles ? Math.round(row.articoli / statistics.totalArticles * 100) : 0}%)</span></span>
            </li>)}
          </ul>
        </CardContent>
      </Card>,
    },
  ];

  return <>
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Statistiche</h1>
        <p className="mt-1 text-sm text-muted-foreground">Movimenti, scarichi per prodotto e fotografia attuale del magazzino.</p>
        <p className="mt-1 text-xs text-muted-foreground">I valori degli scarichi sono stime ai prezzi attuali: gli scarichi non distinguono vendite e rettifiche, quindi non sono fatturato o utile.</p>
      </div>
      <div className="space-y-2">
        <Select value={period} onValueChange={setPeriod}>
          <SelectTrigger aria-label="Periodo dei movimenti" className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>{["7", "30", "90"].map((days) => <SelectItem key={days} value={days}>Ultimi {days} giorni</SelectItem>)}</SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Il periodo vale per i movimenti e gli scarichi.</p>
      </div>
    </div>
    <StatisticsWidgetLayout widgets={widgets} />
    <p className="text-xs text-muted-foreground">Dati aggiornati alle {new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" }).format(new Date(statistics.updatedAt))}. Gli aggiornamenti seguono la sincronizzazione automatica del magazzino.</p>
  </>;
}
