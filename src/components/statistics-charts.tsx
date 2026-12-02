"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, Pie, PieChart, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { euros, quantity } from "@/lib/numbers";
import type { Statistics } from "@/lib/statistics";

const movementConfig = {
  carichi: { label: "Carichi", color: "var(--primary)" },
  scarichi: { label: "Scarichi", color: "var(--chart-2)" },
} satisfies ChartConfig;
const categoryConfig = { valore: { label: "Valore stimato", color: "var(--chart-2)" } } satisfies ChartConfig;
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
  const totals = daily.reduce((sum, day) => ({ carichi: sum.carichi + day.carichi, scarichi: sum.scarichi + day.scarichi }), { carichi: 0, scarichi: 0 });
  const critical = statistics.stock[1].articoli + statistics.stock[2].articoli;
  const hasMovements = totals.carichi + totals.scarichi > 0;
  const hasValue = statistics.categories.some((category) => category.valore > 0);
  const categoryHeight = Math.max(256, statistics.categories.length * 38);
  return <>
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Statistiche</h1>
        <p className="mt-1 text-sm text-muted-foreground">Movimenti nel tempo e fotografia attuale del magazzino.</p>
      </div>
      <div className="space-y-2">
        <Select value={period} onValueChange={setPeriod}>
          <SelectTrigger aria-label="Periodo dei movimenti" className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>{["7", "30", "90"].map((days) => <SelectItem key={days} value={days}>Ultimi {days} giorni</SelectItem>)}</SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Il periodo riguarda solo i movimenti.</p>
      </div>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[
        ["Valore attuale", euros(statistics.totalValue), "Solo articoli attivi"],
        ["Articoli critici", `${critical} / ${statistics.totalArticles}`, "Sotto scorta o esauriti"],
        ["Carichi nel periodo", quantity(totals.carichi), "Numero di operazioni"],
        ["Scarichi nel periodo", quantity(totals.scarichi), "Numero di operazioni"],
      ].map(([label, value, note]) => <Card key={label} className="shadow-none"><CardContent className="space-y-3 p-5">
        <h2 className="text-xs font-medium text-muted-foreground">{label}</h2>
        <p className="text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
        <p className="text-xs text-muted-foreground">{note}</p>
      </CardContent></Card>)}
    </div>
    <Card className="min-w-0 shadow-none">
      <CardHeader>
        <CardTitle>Andamento dei movimenti</CardTitle>
        <CardDescription>Numero giornaliero di carichi e scarichi, inclusi carichi iniziali, rettifiche e articoli archiviati. Giorni nel fuso Europe/Rome.</CardDescription>
      </CardHeader>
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
    </Card>
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      <Card className="min-w-0 shadow-none">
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
      </Card>
      <Card className="min-w-0 shadow-none">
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
      </Card>
    </div>
    <p className="text-xs text-muted-foreground">Dati aggiornati alle {new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" }).format(new Date(statistics.updatedAt))}. Gli aggiornamenti seguono la sincronizzazione automatica del magazzino.</p>
  </>;
}
